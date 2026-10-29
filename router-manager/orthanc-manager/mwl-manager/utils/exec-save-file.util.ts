/**
 * @file  [exec-save-file.util.ts]
 * @description This is to execute dump2dcm command to save txt to wl.
 * @author Quest-Global
 */

import { execFile } from 'child_process';

/**
 * Used to execute shell command for dump2dcm and returns the output.
 *
 * @param {string} command - The path to the executable.
 * @param {string[]} args - An array of arguments to pass to the executable.
 * @returns {Promise<{ stdout: string; stderr: string }>} - Resolves with command output or rejects with error.
 *
 */
export function execSaveFile(command: string, args: string[]): Promise<{ stdout: string; stderr: string }> {
    return new Promise((resolve, reject) => {
        execFile(command, args, { windowsHide: true }, (error, stdout, stderr) => {
            if (error) {
                reject(new Error(stderr || error.message));
                return;
            }
            resolve({ stdout, stderr });
        });
    });
}
