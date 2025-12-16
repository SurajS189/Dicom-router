/**
 * @file  [starterStoper.ts]
 * @description This is to start and stop orthanc with status check.
 * @author Quest-Global
 */

import os from 'os';
import axios from 'axios';
import { exec, spawn } from 'child_process';
import path from 'path';
import { ENVIRONMENT } from '../../configurationManager';
import { OrthancClient } from '../../apiManager';
import { CONSTANT, loggerService } from '../../utilities';
import { initOrthanc } from '../initOrthanc';
import { inspect } from 'util';
import { OrthancStableSeriesQueue } from '../S3Manager/workers/stable-series.queue';

const defaultOrthancPath = path.join(os.homedir(), '.spark-dicom-router', 'Orthanc-MacOS-25.6.4-stable', 'startOrthanc.command');
const commandPath = ENVIRONMENT.ORTHANC_START_COMMAND_PATH || defaultOrthancPath;
const orthancStartCommandFilePath = path.resolve(commandPath);
let isProcessing = false;


/**
 * Checks if Orthanc server is running by querying its status endpoint.
 * If Orthanc is down or unreachable, attempts to start it automatically.
 * Ensures only one status check runs concurrently.
 */
async function checkSystemStatus() {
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
        } else {
            await executeStartOrthanc();
        }
    } catch (error: unknown) {
        if (axios.isAxiosError(error)) {
            if (error.response) {
                await executeStartOrthanc();
                loggerService.warn(`Orthanc responded with error status: ${error.response.status}`);
            } else if (error.request) {
                await executeStartOrthanc();
                loggerService.warn(`No response from Orthanc server. Network error or server down.`);
            } else {
                loggerService.warn(`Axios error: ${error.message}`);
            }
        } else {
            loggerService.warn(`Error: ${inspect(error)}`);
        }
    } finally {
        loggerService.info(`Ending checkSystemStatus()`);
        isProcessing = false;
    }
}

// Stop Orthanc based on Platform
async function stopOrthanc(): Promise<void> {
    const { platform } = process;
    const command: string =
    platform === CONSTANT.PACKAGE.PLATFORM.WINDOWS ? 'taskkill /IM Orthanc.exe /F' : 'killall Orthanc';

    loggerService.warn(`[invokeCommandToKill] Executing stop command: ${command}\n`);
    await new Promise<void>((resolve) => {
        exec(command, (error, stdout, stderr) => {
            if (error) {
                loggerService.warn(
                    `[stopOrthanc] Command failed: ${command}\n${stderr || error.message}`
                );
                return;
            }
            resolve();
        });
    });

    loggerService.info('Orthanc stopped successfully');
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
        ...(platform === CONSTANT.PACKAGE.PLATFORM.WINDOWS ? { windowsHide: true } : {})
    };

    if (platform === CONSTANT.PACKAGE.PLATFORM.WINDOWS) {
        command = startPath;
        args = [];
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

        // Detach so Orthanc outlives this process
        child.unref();

        resolve(); // resolve immediately; health checks confirm readiness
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
setInterval(() => checkSystemStatus(), ENVIRONMENT.ORTHANC_START_STOP_PROCESS_INTERVAL_MS);

// Listen for shutdown signals to optionally stop Orthanc
const shutdownSignals: any = ['SIGINT', 'SIGTERM'];
shutdownSignals.forEach((signal: string) => {
    process.on(signal, async() => {
        const shutdownOrthanc = ENVIRONMENT.ORTHANC_STOP_WHEN_ROUTER_SHUTDOWN?.toLowerCase() === 'true' ? true : false;
        if (shutdownOrthanc) {
            await gracefulShutdownOrthanc(signal);
            await OrthancStableSeriesQueue.drainAndShutdown();
        }
    });
});

process.on('uncaughtException', (error) => {
    loggerService.error(`uncaughtException: ${inspect(error)}`);
});
process.on('unhandledRejection', (error) => {
    loggerService.error(`unhandledRejection: ${inspect(error)}`);
});
