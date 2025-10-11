/**
 * @file  [path.ts]
 * @description Defines the database paths
 * @author Quest-Global
 */


import os from 'os';
import path from 'path';

export function getDataDir(appName = 'ixc-dicom-router-app'): string {
    const env = process.env.DATA_DIR?.trim();
    if (env) return env;

    if (process.platform === 'win32') {
        return path.join(
            process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'),
            appName
        );
    } else if (process.platform === 'darwin') {
        return path.join(os.homedir(), 'Library', 'Application Support', appName);
    }
    return path.join(
        process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share'),
        appName
    );
}
