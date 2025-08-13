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

const orthancStatusURL = ENVIRONMENT.ORTHANC_STATUS_URL || "http://localhost:8042/system";
const defaultOrthancPath = path.join(os.homedir(), 'work', 'Orthanc', 'Orthanc-MacOS-25.6.4-stable', 'startOrthanc.command');
const commandPath = ENVIRONMENT.ORTHANC_START_COMMAND_PATH || defaultOrthancPath;
const orthancStartCommandFilePath = path.resolve(commandPath);
let isProcessing = false;

async function checkSystemStatus() {
    if (isProcessing) {
        console.log(`[${new Date().toISOString()}]: Skipped checking orthanc status due to another in progress...`);
        return;
    }
    isProcessing = true;
    console.log(`[${new Date().toISOString()}]: Starting checkSystemStatus()`);

    try {
        const response = await axios.get(orthancStatusURL);
        if (response.status === 200) {
            console.log(`[${new Date().toISOString()}]: Orthanc is running...`);
        } else {
            console.warn(`[${new Date().toISOString()}]: Orthanc is not running... status code: ${response.status}`);
            await executeStartOrthanc();
        }
    } catch (error: unknown) {
        if (axios.isAxiosError(error)) {
            if (error.response) {
                await executeStartOrthanc();
                console.warn(`[${new Date().toISOString()}]: Orthanc responded with error status: ${error.response.status}`);
            } else if (error.request) {
                await executeStartOrthanc();
                console.warn(`[${new Date().toISOString()}]: No response from Orthanc server. Network error or server down.`);
            } else {
                console.warn(`[${new Date().toISOString()}]: Axios error: ${error.message}`);
            }
        } else {
            console.warn(`[${new Date().toISOString()}]: Error: ${error}`);
        }
    } finally {
        console.log(`[${new Date().toISOString()}]: Ending checkSystemStatus()`);
        isProcessing = false;
    }
}

function stopOrthanc(): Promise<void> {
    return new Promise((resolve, reject) => {
        exec(`pkill Orthanc`, (error, stdout, stderr) => {
            if (error) {
                console.error('Failed to stop Orthanc:', stderr || error.message);
                reject(error);
                return;
            }
            console.log('Orthanc stopped successfully');
            resolve();
        });
    });
}

function executeStartOrthanc(): Promise<void> {
    return new Promise((resolve, reject) => {
        console.log(`[${new Date().toISOString()}]: Spawning Orthanc Server...`);

        const child = spawn('bash', [orthancStartCommandFilePath], {
            detached: true,
            stdio: 'ignore',
        });

        child.on('error', (err) => {
            console.error(`[${new Date().toISOString()}]: Failed to start Orthanc:`, err);
            reject(err);
        });

        child.unref(); // Allow the parent process to exit independently
        resolve();     // Resolve immediately
    });
}

async function gracefulShutdownOrthanc(signal: string) {
    console.log(`\n[${new Date().toISOString()}]: Received ${signal}. Shutting down Orthanc...`);
    try {
        await stopOrthanc();
        console.log(`[${new Date().toISOString()}]: Orthanc shutdown complete.`);
    } catch (err) {
        console.error('Error during Orthanc shutdown:', err);
    }
}

setInterval(() => checkSystemStatus(), 5000);

const shutdownSignals: NodeJS.Signals[] = ['SIGINT', 'SIGTERM'];
shutdownSignals.forEach((signal) => {
    process.on(signal, async () => {
        const shutdownOrthanc = ENVIRONMENT.ORTHANC_STOP_WHEN_ROUTER_SHUTDOWN?.toLowerCase() === 'true' ? true : false;
        if (shutdownOrthanc) {
            await gracefulShutdownOrthanc(signal);
        }
    });
});

