/**
 * @file health-check.ts
 * @description Health checker for monitoring the router application and restarting it if it goes down.
 * @author Quest-Global
 */

import * as http from 'http';
import * as path from 'path';
import * as fs from 'fs';
import { spawn } from 'child_process';
import cron from 'node-cron';

import { loadConfigFile } from '../routerManager/configurationManager/environment';
import { CONSTANT } from '../routerManager/utilities';
import { Logger } from '../routerManager/utilities/logger';
import { EnvironmentConfig } from '../routerManager/modelsManager';

const { HEALTH_ENDPOINT, ROUTER_FILE_PATH } = CONSTANT.ROUTER_HEALTH_CHECK;
const logger = new Logger('logs-health-check');

// Health Check
async function checkHealth(port: string): Promise<boolean> {
    return new Promise((resolve) => {
        const req = http.request(
            {
                hostname: 'localhost',
                port: parseInt(port, 10),
                path: HEALTH_ENDPOINT,
                method: 'GET',
                timeout: 5000,
            },
            (res) => resolve(res.statusCode === 200)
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
function resolveBinaryPath(): string {
    const overridePath = ROUTER_FILE_PATH?.trim();

    // If explicit full path is configured → use it
    if (overridePath) {
        return overridePath;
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

// Binary Starter
function startRouterBinary(): void {
    const binaryPath = resolveBinaryPath();

    if (!fs.existsSync(binaryPath)) {
        logger.error(`Router binary not found: ${binaryPath}`);
        return;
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
        stdio: 'ignore', // change to 'inherit' if we want logs
    });

    if (child.pid) {
        logger.info(`Router started with PID: ${child.pid}`);
    } else {
        logger.warn(`Unable to determine child PID`);
    }

    child.unref();
}

// Monitor
async function monitor(config: Partial<EnvironmentConfig>) {
    const port = config.ORTHANC_MANAGER_PORT;

    if (!port) {
        logger.error('ORTHANC_MANAGER_PORT not found');
        process.exit(1);
    }

    const restartOnFailure =
        config.HEALTH_CHECK_RESTART_ON_FAILURE ??
        CONSTANT.ROUTER_HEALTH_CHECK.RESTART_ON_FAILURE;

    const restartDelay =
        config.HEALTH_CHECK_RESTART_DELAY_MS ??
        CONSTANT.ROUTER_HEALTH_CHECK.RESTART_DELAY_MS;

    const schedule =
        config.HEALTH_CHECK_CRON_SCHEDULE ??
        CONSTANT.ROUTER_HEALTH_CHECK.HEALTH_CHECK_CRON_SCHEDULE;

    let isRestarting = false;

    const evaluate = async() => {
        const healthy = await checkHealth(port);

        if (healthy) {
            logger.info('✓ Router application is healthy');
            return;
        }

        logger.warn('✗ Router application is DOWN');

        if (restartOnFailure && !isRestarting) {
            isRestarting = true;
            logger.info('Restarting router application...');

            setTimeout(() => {
                try {
                    startRouterBinary();
                } catch (err) {
                    logger.error(`Restart failed: ${err}`);
                } finally {
                    isRestarting = false;
                }
            }, restartDelay);
        }
    };

    logger.info(`Monitoring router on port ${port}`);
    logger.info(`Health endpoint: ${HEALTH_ENDPOINT}`);

    await evaluate(); // initial check
    cron.schedule(schedule, evaluate);
}

// Start monitoring with loaded config
const config = loadConfigFile() as Partial<EnvironmentConfig>;
monitor(config);
