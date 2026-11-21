/**
 * @file health-check.ts
 * @description Health checker for monitoring the router application and restarting it if it goes down.
 * @author Quest-Global
 */

import * as http from 'http';
import * as path from 'path';
import * as fs from 'fs';
import { execFileSync, spawn } from 'child_process';
import cron from 'node-cron';

import { loadConfigFile } from '../router-manager/configuration-manager/environment';
import { CONSTANT } from '../router-manager/utilities';
import { Logger } from '../router-manager/utilities/logger';
import { EnvironmentConfig } from '../router-manager/models-manager';
import { ENVIRONMENT } from '../router-manager/configuration-manager';

const { HEALTH_ENDPOINT, HEALTH_CHECK_TIMEOUT_MS, RESTART_CHECK_INTERVAL_MS, RESTART_TIMEOUT_MS } = CONSTANT.ROUTER_HEALTH_CHECK;
const logger = new Logger('logs-health-check', ENVIRONMENT.HEALTH_CHECK_MAXIMUM_LOG_FILES); // Keep last 5 log files

// Health Check
async function checkHealth(port: number): Promise<boolean> {
    return new Promise((resolve) => {
        const req = http.request(
            {
                hostname: 'localhost',
                port,
                path: HEALTH_ENDPOINT,
                method: 'GET',
                timeout: HEALTH_CHECK_TIMEOUT_MS,
            },
            (res) => {
                res.resume(); // drain response body
                resolve(res.statusCode === 200);
            },
        );

        req.on('error', () => resolve(false));

        req.on('timeout', () => {
            req.destroy();
            resolve(false);
        });

        req.end();
    });
}

// Binary Resolution Logic
function resolveBinaryPath(overridePath?: string): string {
    const configuredPath = overridePath?.trim();

    // If explicit full path is configured → use it
    if (configuredPath) {
        return configuredPath;
    }

    // Otherwise resolve from same directory as current executable
    // Works for both `node script.js` and pkg binary
    const baseDir = path.dirname(process.execPath);

    const platformMap: Record<string, string> = {
        darwin: 'macos',
        linux: 'linux',
        win32: 'win',
    };

    const platform = platformMap[process.platform];
    if (!platform) {
        throw new Error(`Unsupported platform: ${process.platform}`);
    }

    const ext = process.platform === 'win32' ? '.exe' : '';
    const filename = `ixc-router-${platform}-${process.arch}${ext}`;

    return path.join(baseDir, filename);
}

function restartManagedRouter(): boolean {
    if (process.platform === 'darwin') {
        // The router and checker share an unprivileged service account. launchd restarts
        // the router after it shuts down, so the checker never launches a second copy.
        const output = execFileSync('/bin/launchctl', ['print', 'system/com.ixc.router'], { encoding: 'utf8', timeout: 5000 });
        const pid = /^\s*pid = (\d+)$/m.exec(output)?.[1];
        if (pid) process.kill(Number(pid), 'SIGTERM');
        return true;
    }
    if (process.platform === 'win32') {
        execFileSync(path.join(path.dirname(process.execPath), 'IXCRouter.exe'), ['restart'], { windowsHide: true, timeout: 45_000 });
        return true;
    }
    throw new Error('Unsupported router service platform');
}

// Binary Starter
function startRouterBinary(): boolean {
    const binaryPath = resolveBinaryPath(config.HEALTH_CHECK_ROUTER_FILE_PATH);

    if (!fs.existsSync(binaryPath)) {
        logger.error(`Router binary not found: ${binaryPath}`);
        return false;
    }

    // Ensure executable permission on Unix systems
    if (process.platform !== 'win32') {
        try {
            fs.chmodSync(binaryPath, 0o755);
        } catch (err) {
            logger.warn(`Failed to set executable permission: ${err}`);
        }
    }

    logger.info(`Launching router binary: ${binaryPath}`);

    const child = spawn(binaryPath, [], {
        detached: true,
        windowsHide: true, // a restart must not pop a console window; the router logs to its own file
        stdio: 'ignore', // change to 'inherit' if we want logs
    });

    child.on('error', (err) => {
        logger.error(`Failed to start router binary: ${err.message}`);
    });

    if (child.pid) {
        logger.info(`Router started with PID: ${child.pid}`);
    } else {
        logger.warn(`Unable to determine child PID`);
        return false;
    }

    child.unref();
    return true;
}

// Monitor
async function monitor(config: Partial<EnvironmentConfig>) {
    const rawPort = config.ORTHANC_MANAGER_PORT ?? CONSTANT.ORTHANC.PORT;
    const port = Number(rawPort);

    if (!rawPort || !Number.isInteger(port) || port < 1 || port > 65535) {
        logger.error(`Invalid ORTHANC_MANAGER_PORT: ${rawPort} - must be an integer between 1 and 65535`);
        process.exit(1);
    }

    const restartOnFailure = config.HEALTH_CHECK_RESTART_ON_FAILURE ?? CONSTANT.ROUTER_HEALTH_CHECK.RESTART_ON_FAILURE;
    const schedule = config.HEALTH_CHECK_CRON_SCHEDULE ?? CONSTANT.ROUTER_HEALTH_CHECK.HEALTH_CHECK_CRON_SCHEDULE;
    const maxRetries = config.HEALTH_CHECK_RETRY_COUNT_WHEN_DOWN ?? CONSTANT.ROUTER_HEALTH_CHECK.RETRY_COUNT_WHEN_DOWN;
    const retryDelayMs = config.HEALTH_CHECK_RETRY_DELAY_MS ?? CONSTANT.ROUTER_HEALTH_CHECK.RETRY_DELAY_MS;

    let isEvaluating = false;
    let isRestarting = false;

    const evaluate = async() => {
        if (isEvaluating) {
            logger.warn('Skipping health check: previous execution still running');
            return;
        }

        isEvaluating = true;
        try {
            const healthy = await checkHealth(port);

            if (healthy) {
                logger.info('✓ Router application is healthy');
                return;
            }

            logger.warn('✗ Router application is DOWN');

            let retryCount = 0;
            let isStillDown = true;

            while (retryCount < maxRetries) {
                logger.info(`Retrying health check (${retryCount + 1}/${maxRetries}) after ${retryDelayMs / 1000} seconds...`);
                // Wait some seconds before retry
                await new Promise((resolve) => setTimeout(resolve, retryDelayMs));

                const retryHealthy = await checkHealth(port);
                if (retryHealthy) {
                    logger.info('✓ Router application is healthy after retry');
                    isStillDown = false;
                    break;
                }

                retryCount++;
                if (retryCount < maxRetries) {
                    logger.warn(`✗ Retry ${retryCount} failed, router still DOWN`);
                }
            }

            // Only restart if still down after all retries
            if (isStillDown && restartOnFailure && !isRestarting) {
                isRestarting = true;
                logger.info('Restarting router application after failed retries...');

                try {
                    const started = process.env.IXC_ROUTER_MANAGED_SERVICE === '1' ? restartManagedRouter() : startRouterBinary();
                    if (started) {
                        const restartCheckIntervalMs = RESTART_CHECK_INTERVAL_MS;
                        const restartTimeoutMs = RESTART_TIMEOUT_MS;
                        const startTime = Date.now();
                        while (Date.now() - startTime < restartTimeoutMs) {
                            await new Promise((resolve) => setTimeout(resolve, restartCheckIntervalMs));

                            if (await checkHealth(port)) {
                                logger.info('✓ Router application is healthy after restart');
                                return;
                            }
                        }
                        logger.error('Router application did not become healthy after restart timeout');
                    }
                } catch (err) {
                    logger.error(`Restart failed: ${err}`);
                } finally {
                    isRestarting = false;
                }
            }
        } finally {
            isEvaluating = false;
        }
    };

    logger.info(`Monitoring router on port ${port} on endpoint ${CONSTANT.ROUTER_HEALTH_CHECK.HEALTH_ENDPOINT}`);

    if (!cron.validate(schedule)) {
        logger.error(`Invalid health check cron schedule: ${schedule}`);
        return;
    }

    cron.schedule(schedule, () => {
        evaluate().catch((err) => {
            logger.error(`Health check execution failed: ${err}`);
        });
    });
}

// Start monitoring with loaded config
const config = loadConfigFile() as Partial<EnvironmentConfig>;
monitor(config);
