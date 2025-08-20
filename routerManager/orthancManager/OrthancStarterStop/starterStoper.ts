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
import { fileURLToPath } from "url";
import { loggerService } from '../../utilities';
const __filename = fileURLToPath(import.meta.url);
const logger = loggerService.createLogger(__filename);


const orthancStatusURL = ENVIRONMENT.ORTHANC_STATUS_URL || "http://localhost:8042/system";
const defaultOrthancPath = path.join(os.homedir(), 'work', 'Orthanc', 'Orthanc-MacOS-25.6.4-stable', 'startOrthanc.command');
const commandPath = ENVIRONMENT.ORTHANC_START_COMMAND_PATH || defaultOrthancPath;
const orthancStartCommandFilePath = path.resolve(commandPath);
let isProcessing = false;


/**
 * Checks if Orthanc server is running by querying its status endpoint.
 * If Orthanc is down or unreachable, attempts to start it automatically.
 * Ensures only one status check runs concurrently.
 */
async function checkSystemStatus() {
    if (isProcessing) {
        logger.info(`Skipped checking orthanc status due to another in progress...`);
        return;
    }
    isProcessing = true;
    logger.info(`Starting checkSystemStatus()`);

    try {
        const response = await axios.get(orthancStatusURL);
        if (response.status === 200) {
            logger.info(`Orthanc is running...`);
        } else {
            logger.warn(`Orthanc is not running... status code: ${response.status}`);
            await executeStartOrthanc();
        }
    } catch (error: unknown) {
        if (axios.isAxiosError(error)) {
            if (error.response) {
                await executeStartOrthanc();
                logger.warn(`Orthanc responded with error status: ${error.response.status}`);
            } else if (error.request) {
                await executeStartOrthanc();
                logger.warn(`No response from Orthanc server. Network error or server down.`);
            } else {
                logger.warn(`Axios error: ${error.message}`);
            }
        } else {
            logger.warn(`Error: ${error}`);
        }
    } finally {
        logger.info(`Ending checkSystemStatus()`);
        isProcessing = false;
    }
}

// Stops Orthanc server by killing its process.
function stopOrthanc(): Promise<void> {
    return new Promise((resolve, reject) => {
        exec(`pkill Orthanc`, (error, stdout, stderr) => {
            if (error) {
                logger.error('Failed to stop Orthanc:', stderr || error.message);
                reject(error);
                return;
            }
            logger.info('Orthanc stopped successfully');
            resolve();
        });
    });
}

// Starts the Orthanc server by spawning the configured start command in detached mode.
function executeStartOrthanc(): Promise<void> {
    return new Promise((resolve, reject) => {
        logger.info(`Spawning Orthanc Server...`);

        const child = spawn('bash', [orthancStartCommandFilePath], {
            detached: true,
            stdio: 'ignore',
        });

        child.on('error', (err) => {
            logger.error(`Failed to start Orthanc:`, err);
            reject(err);
        });

        child.unref(); // Allow the parent process to exit independently
        resolve();     // Resolve immediately
    });
}

// Gracefully shuts down Orthanc by stopping its process when the server receives termination signals.
async function gracefulShutdownOrthanc(signal: string) {
    logger.info(`\nReceived ${signal}. Shutting down Orthanc...`);
    try {
        await stopOrthanc();
        logger.info(`Orthanc shutdown complete.`);
    } catch (err) {
        logger.error('Error during Orthanc shutdown:', err);
    }
}

// Poll Orthanc status every 5 seconds
setInterval(() => checkSystemStatus(), 5000);

// Listen for shutdown signals to optionally stop Orthanc
const shutdownSignals: NodeJS.Signals[] = ['SIGINT', 'SIGTERM'];
shutdownSignals.forEach((signal) => {
    process.on(signal, async () => {
        const shutdownOrthanc = ENVIRONMENT.ORTHANC_STOP_WHEN_ROUTER_SHUTDOWN?.toLowerCase() === 'true' ? true : false;
        if (shutdownOrthanc) {
            await gracefulShutdownOrthanc(signal);
        }
    });
});

