/**
 * @file  [execSaveFile.util.ts]
 * @description This is to execute dump2dcm command to save txt to wl.
 * @author Quest-Global  
 */

import { execFile } from 'child_process';

export function execSaveFile(command: string, args: string[]): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    execFile(command, args, (error, stdout, stderr) => {
      if (error) {
        reject(new Error(stderr || error.message));
        return;
      }
      resolve({ stdout, stderr });
    });
  });
}
