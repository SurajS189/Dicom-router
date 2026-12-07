/**
 * @file  [starter-stoper.ts]
 * @description This is to start and stop orthanc with status check.
 * @author Quest-Global
 */

import axios from 'axios';
import { exec, spawn } from 'child_process';
import path from 'path';
import fs from 'fs/promises';
import { ENVIRONMENT } from '../../configuration-manager';
import { getDefaultOrthancStartCommandPath } from '../../configuration-manager/path-utils';
import { OrthancClient } from '../../api-manager';
import { CONSTANT, loggerService } from '../../utilities';
import { initOrthanc } from '../init-orthanc';
import { inspect } from 'util';
import { orthancErrorSummary } from '../../api-manager/orthanc-error-summary';
import { OrthancStableSeriesQueue } from '../s3-manager/workers/stable-series.queue';

const defaultOrthancPath = getDefaultOrthancStartCommandPath();
const commandPath = ENVIRONMENT.ORTHANC_START_COMMAND_PATH || defaultOrthancPath;
const orthancStartCommandFilePath = path.resolve(commandPath);
let isProcessing = false;

// Restart backoff. The status check runs every few seconds; without this, an Orthanc that
// cannot start (bad modality name, port in use, missing VC++ runtime) is relaunched on
// every tick forever, which buries the real error under an endless stream of restarts.
const RESTART_BACKOFF_BASE_MS = 15000;
const RESTART_BACKOFF_MAX_MS = 5 * 60 * 1000;
let failedStartAttempts = 0;
let nextStartAllowedAt = 0;
let startupReadinessRequested = false;
let startupReadiness: Promise<void> | undefined;

// Orthanc writes its own log here (Windows), so its crash reason can be shown in the router log.
const orthancLogFilePath = path.join(path.dirname(orthancStartCommandFilePath), 'orthanc.log');
const ORTHANC_LOG_TAIL_BYTES = 2048;

/**
 * Checks if Orthanc server is running by querying its status endpoint.
 * If Orthanc is down or unreachable, attempts to start it automatically.
 * Ensures only one status check runs concurrently.
 */
async function checkSystemStatus() {
    // The router owns startup sequencing. Don't health-ping Orthanc while the DB or
    // SPARK startup checks are running; the startup gate below launches it first.
    if (!startupReadinessRequested || startupReadiness) return;
    await initOrthanc(orthancStartCommandFilePath);
    if (isProcessing) {
        loggerService.info(`Skipped checking orthanc status due to another in progress...`);
        return;
    }
    isProcessing = true;
    loggerService.info(`Starting checkSystemStatus()`);

    try {
        if (await OrthancClient.checkOrthancStatus()) {
            loggerService.info(`Orthanc is running...`);
            failedStartAttempts = 0;
            nextStartAllowedAt = 0;
        } else {
            await startOrthancWithBackoff();
        }
    } catch (error: unknown) {
        if (axios.isAxiosError(error)) {
            if (error.response) {
                loggerService.warn(`Orthanc responded with error status: ${error.response.status}`);
                await startOrthancWithBackoff();
            } else if (error.request) {
                loggerService.warn(`No response from Orthanc server. Network error or server down.`);
                await startOrthancWithBackoff();
            } else {
                loggerService.warn(`Axios error: ${error.message}`);
            }
        } else {
            loggerService.warn(`Orthanc status error: ${orthancErrorSummary(error)}`);
        }
    } finally {
        loggerService.info(`Ending checkSystemStatus()`);
        isProcessing = false;
    }
}

/** Start Orthanc, then poll readiness without logging expected cold-start refusals. */
export function ensureOrthancReady(timeoutMs = 30_000): Promise<void> {
    startupReadinessRequested = true;
    if (startupReadiness) return startupReadiness;
    startupReadiness = (async() => {
        await initOrthanc(orthancStartCommandFilePath);
        try {
            if (await OrthancClient.checkOrthancStatus({ quiet: true })) return;
        } catch {
            // A single silent probe avoids starting a duplicate if Orthanc is already up.
        }
        await executeStartOrthanc();
        const deadline = Date.now() + timeoutMs;
        while (Date.now() < deadline) {
            await new Promise(resolve => setTimeout(resolve, 500));
            try {
                if (await OrthancClient.checkOrthancStatus({ quiet: true })) {
                    failedStartAttempts = 0;
                    nextStartAllowedAt = 0;
                    return;
                }
            } catch {
                // Orthanc is still initializing; keep waiting without logging this expected state.
            }
        }
        failedStartAttempts = 1;
        nextStartAllowedAt = Date.now() + RESTART_BACKOFF_BASE_MS;
        throw new Error(`Orthanc did not become ready within ${Math.ceil(timeoutMs / 1000)} seconds. Check ${orthancLogFilePath}.`);
    })().finally(() => { startupReadiness = undefined; });
    return startupReadiness;
}

// Stop Orthanc based on Platform
async function stopOrthanc(): Promise<void> {
    const { platform } = process;
    const command: string =
    platform === CONSTANT.PACKAGE.PLATFORM.WINDOWS ? 'taskkill /IM Orthanc.exe /F' : 'killall Orthanc';

    loggerService.warn(`[invokeCommandToKill] Executing stop command: ${command}\n`);
    await new Promise<void>((resolve) => {
        exec(command, { windowsHide: true }, (error, stdout, stderr) => {
            if (error) {
                loggerService.warn(
                    `[stopOrthanc] Command failed: ${command}\n${stderr || error.message}`
                );
            }
            resolve();
        });
    });

    loggerService.info('Orthanc stopped successfully');
}

/**
 * Start Orthanc unless a recent attempt is still inside its backoff window. Each failed
 * attempt doubles the wait (15s, 30s, 60s ... capped at 5 min); a healthy status check resets it.
 */
async function startOrthancWithBackoff(): Promise<void> {
    const now = Date.now();
    if (now < nextStartAllowedAt) {
        loggerService.info(`Orthanc still down; next start attempt in ${Math.ceil((nextStartAllowedAt - now) / 1000)}s`);
        return;
    }

    failedStartAttempts++;
    const delay = Math.min(RESTART_BACKOFF_BASE_MS * 2 ** (failedStartAttempts - 1), RESTART_BACKOFF_MAX_MS);
    nextStartAllowedAt = now + delay;

    if (failedStartAttempts > 1) {
        loggerService.error(
            `Orthanc is still not responding after ${failedStartAttempts - 1} start attempt(s). Retrying now, then waiting ${delay / 1000}s. ` +
                `Check ${orthancLogFilePath}, or run Orthanc.exe orthanc.json from that folder to see the error.`,
        );
    }

    try {
        await executeStartOrthanc();
    } catch (error) {
        loggerService.error(`Failed to launch Orthanc: ${inspect(error)}`);
    }
}

/** Last few lines of Orthanc's own log file, or '' if it cannot be read. */
async function readOrthancLogTail(): Promise<string> {
    try {
        const fh = await fs.open(orthancLogFilePath, 'r');
        try {
            const { size } = await fh.stat();
            const length = Math.min(size, ORTHANC_LOG_TAIL_BYTES);
            const buffer = Buffer.alloc(length);
            await fh.read(buffer, 0, length, size - length);
            return buffer.toString('utf-8').trim();
        } finally {
            await fh.close();
        }
    } catch {
        return '';
    }
}

// Start Orthanc based on platform
async function executeStartOrthanc(): Promise<void> {
    const startPath = orthancStartCommandFilePath;
    const {platform} = process;

    // Prepare platform-specific spawn config
    let command: string;
    let args: string[] = [];
    const options: Parameters<typeof spawn>[2] = {
        detached: true,
        stdio: 'ignore',
        // Windows: launch Orthanc.exe itself, hidden, from its own folder (orthanc.json uses
        // relative paths). Going through run-orthanc.cmd needed a shell (Node refuses to spawn
        // .cmd directly, CVE-2024-27980) and the script relaunches itself via PowerShell, so
        // every restart flashed a PowerShell window. An .exe needs neither.
        ...(platform === CONSTANT.PACKAGE.PLATFORM.WINDOWS ? { windowsHide: true, cwd: path.dirname(startPath) } : {}),
    };

    if (platform === CONSTANT.PACKAGE.PLATFORM.WINDOWS) {
        command = path.join(path.dirname(startPath), 'Orthanc.exe');
        args = ['orthanc.json', `--logfile=${orthancLogFilePath}`];
    } else {
        // macOS/Linux: try to ensure executable bit; non-fatal if it fails
        command = '/bin/bash';
        args = [startPath];
    }

    loggerService.info(`Spawning Orthanc (platform=${platform}) with: ${command} ${args.join(' ')}`);

    await new Promise<void>((resolve, reject) => {
        const child = spawn(command, args, options);

        child.on('error', (error) => {
            loggerService.error(`Failed to start Orthanc: ${inspect(error)}`);
            reject(error); // no `return` here
        });

        child.once('spawn', () => {
            child.unref();
            resolve();
        });

        // Orthanc normally runs for the router's lifetime, so an exit here usually means it
        // crashed on startup. Put its own reason in the router log instead of only ECONNREFUSED.
        child.once('exit', async(code, signal) => {
            const tail = await readOrthancLogTail();
            loggerService.error(`Orthanc exited (code=${code ?? 'none'}, signal=${signal ?? 'none'}).${tail ? ` Last Orthanc log lines:\n${tail}` : ''}`);
        });
    });
}



// Gracefully shuts down Orthanc by stopping its process when the server receives termination signals.
async function gracefulShutdownOrthanc(signal: string) {
    loggerService.info(`\nReceived ${signal}. Shutting down Orthanc...`);
    try {
        await stopOrthanc();
        loggerService.info(`Orthanc shutdown complete.`);
    } catch (error) {
        loggerService.error(`Error during Orthanc shutdown: ${inspect(error)}`);
    }
}

// Poll Orthanc status in interval
const statusInterval = setInterval(() => checkSystemStatus(), ENVIRONMENT.ORTHANC_START_STOP_PROCESS_INTERVAL_MS);

// Listen for shutdown signals to optionally stop Orthanc
const shutdownSignals: any = ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGQUIT', 'SIGBREAK'];
if (ENVIRONMENT.ORTHANC_STOP_WHEN_ROUTER_SHUTDOWN) {
    shutdownSignals.forEach((signal: string) => {
        process.on(signal, async() => {
            clearInterval(statusInterval);
            try {
                await gracefulShutdownOrthanc(signal);
                await OrthancStableSeriesQueue.drainAndShutdown();
            } catch (error) {
                loggerService.error(`[shutdown] Error during shutdown: ${inspect(error)}`);
            } finally {
                process.exit(CONSTANT.ORTHANC.EXIT_CODE);
            }
        });
    });
}

process.on('uncaughtException', (error) => {
    loggerService.error(`uncaughtException: ${orthancErrorSummary(error)}`);
});
process.on('unhandledRejection', (error) => {
    loggerService.error(`unhandledRejection: ${orthancErrorSummary(error)}`);
});
