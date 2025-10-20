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
import { CONSTANT } from '../../utilities';
import { initOrthanc } from '../initOrthanc';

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
    if (isProcessing) {
        console.log(`Skipped checking orthanc status due to another in progress...`);
        return;
    }
    isProcessing = true;
    console.log(`Starting checkSystemStatus()`);

    try {
        if (await OrthancClient.checkOrthancStatus()) {
            console.log(`Orthanc is running...`);
        } else {
            await executeStartOrthanc();
        }
    } catch (error: unknown) {
        if (axios.isAxiosError(error)) {
            if (error.response) {
                await executeStartOrthanc();
                console.warn(`Orthanc responded with error status: ${error.response.status}`);
            } else if (error.request) {
                await executeStartOrthanc();
                console.warn(`No response from Orthanc server. Network error or server down.`);
            } else {
                console.warn(`Axios error: ${error.message}`);
            }
        } else {
            console.warn(`Error: ${error}`);
        }
    } finally {
        console.log(`Ending checkSystemStatus()`);
        isProcessing = false;
    }
}

// Stop Orthanc based on Platform
async function stopOrthanc(): Promise<void> {
    const { platform } = process;
    const command: string =
    platform === CONSTANT.PACKAGE.PLATFORM.WINDOWS ? 'taskkill /IM Orthanc.exe /F' : 'killall Orthanc';

    console.warn(`[invokeCommandToKill] Command failed: ${command}\n`);
    await new Promise<void>((resolve) => {
        exec(command, (error, stdout, stderr) => {
            if (error) {
                console.warn(
                    `[stopOrthanc] Command failed: ${command}\n${stderr || error.message}`
                );
                return;
            }
            resolve();
        });
    });

    console.log('Orthanc stopped successfully');
}

// Start Orthanc based on platform
async function executeStartOrthanc(): Promise<void> {
    await initOrthanc(orthancStartCommandFilePath);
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
        const isExe = /\.exe$/i.test(startPath);
        if (isExe) {
            command = startPath;
            args = [];
        } else {
            command = 'cmd.exe';
            args = ['/d', '/s', '/c', `"${startPath}"`];
        }
    } else {
        // macOS/Linux: try to ensure executable bit; non-fatal if it fails
        command = '/bin/bash';
        args = [startPath];
    }

    console.log(`Spawning Orthanc (platform=${platform}) with: ${command} ${args.join(' ')}`);

    await new Promise<void>((resolve, reject) => {
        const child = spawn(command, args, options);

        child.on('error', (err) => {
            console.error('Failed to start Orthanc:', err);
            reject(err); // no `return` here
            console.error('Failed to start Orthanc:', err);
            reject(err); // no `return` here
        });

        // Detach so Orthanc outlives this process
        child.unref();

        resolve(); // resolve immediately; health checks confirm readiness
        // Detach so Orthanc outlives this process
        child.unref();

        resolve(); // resolve immediately; health checks confirm readiness
    });
}



// Gracefully shuts down Orthanc by stopping its process when the server receives termination signals.
async function gracefulShutdownOrthanc(signal: string) {
    console.log(`\nReceived ${signal}. Shutting down Orthanc...`);
    try {
        await stopOrthanc();
        console.log(`Orthanc shutdown complete.`);
    } catch (err) {
        console.error('Error during Orthanc shutdown:', err);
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
        }
    });
});

process.on('uncaughtException', (err) => {
    console.error('uncaughtException:', err);
});
process.on('unhandledRejection', (reason) => {
    console.error('unhandledRejection:', reason);
});
