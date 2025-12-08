/**
 * @file  [path.ts]
 * @description Defines the database paths
 * @author Quest-Global
 */

import os from 'os';
import path from 'path';
import { CONSTANT } from '../../utilities';
import { ENVIRONMENT } from '../../configurationManager';

const LOCAL_DB_PATH = ENVIRONMENT.LOCAL_DB_PATH?.trim();

/**
 * Returns the full path to the local data directory for the application.
 * If not provided, it defaults to the standard OS-specific application data directory:
 * - Windows: %USERPROFILE%\AppData\Local
 * - macOS: ~/Library/Application Support
 * - Linux: ~/.local/share
 *
 * @param {string} [appName=CONSTANT.APP] - The name of the application (used as a subdirectory).
 * @returns {string} The full path to the application's local data directory.
 */
export function getDataDir(appName = CONSTANT.CONFIGURATION.APP): string {
    let basePath: string;

    switch (process.platform) {
        case CONSTANT.PACKAGE.PLATFORM.WINDOWS:
            basePath = LOCAL_DB_PATH || path.join(os.homedir(), 'AppData', 'Local');
            break;
        case CONSTANT.PACKAGE.PLATFORM.MAC:
            basePath = LOCAL_DB_PATH || path.join(os.homedir(), 'Library', 'Application Support');
            break;
        default:
            basePath = LOCAL_DB_PATH || path.join(os.homedir(), '.local', 'share');
    }

    return path.join(basePath, appName);
}
