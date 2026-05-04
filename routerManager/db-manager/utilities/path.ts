/**
 * @file  [path.ts]
 * @description Defines the database paths
 * @author Quest-Global
 */

import os from 'os';
import path from 'path';
import { CONSTANT } from '../../utilities';
import { ENVIRONMENT } from '../../configuration-manager';

const LOCAL_DB_PATH = ENVIRONMENT.LOCAL_DB_PATH?.trim();

/**
 * Returns the full path to the local data directory for the application.
 * If not provided, it defaults to the standard OS-specific application data directory:
 * - Windows: %USERPROFILE%\.spark-dicom-router\local-db
 * - macOS: ~/.spark-dicom-router/local-db
 * - Linux: ~/.spark-dicom-router/local-db
 *
 * @param {string} - The name of the application (used as a directory).
 * @returns {string} The full path to the application's local data directory.
 */
export function getDataDir(dbDirectoryName = CONSTANT.LOCAL_DB.DEFAULT_DIR_NAME): string {
    return LOCAL_DB_PATH || path.join(os.homedir(), CONSTANT.CONFIGURATION.DEFAULT_CONFIG_DIR_NAME, dbDirectoryName);
}
