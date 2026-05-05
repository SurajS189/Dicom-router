/**
 * @file path-utils.ts
 * @description Shared helpers for resolving configuration-related filesystem paths.
 * @author Quest-Global
 */

import os from 'os';
import path from 'path';
import CONSTANT from '../utilities/constant';

const CONFIG_DIR = path.join(os.homedir(), CONSTANT.CONFIGURATION.DEFAULT_CONFIG_DIR_NAME);
const ORTHANC_FOLDER_NAME = CONSTANT.ORTHANC.FOLDER_NAME;

export function resolveConfigPath(configPath: string | undefined, defaultPath: string): string {
    const effectivePath = configPath?.trim() || defaultPath;
    if (!effectivePath) {
        throw new Error('Config path cannot be empty');
    }
    return path.resolve(CONFIG_DIR, effectivePath);
}

export function getDefaultOrthancStartCommandPath(): string {
    const commandName =
        process.platform === CONSTANT.PACKAGE.PLATFORM.WINDOWS
            ? 'run-orthanc.cmd'
            : 'startOrthanc.command';

    return path.resolve(CONFIG_DIR, ORTHANC_FOLDER_NAME, commandName);
}

export function getDefaultOrthancWorklistFolderPath(): string {
    return path.resolve(CONFIG_DIR, ORTHANC_FOLDER_NAME, CONSTANT.ORTHANC.WORKLIST_FOLDER_NAME);
}

export function getDefaultOrthancExportFolderPath(): string {
    return path.resolve(CONFIG_DIR, ORTHANC_FOLDER_NAME, CONSTANT.ORTHANC.EXPORT_FOLDER_NAME);
}
