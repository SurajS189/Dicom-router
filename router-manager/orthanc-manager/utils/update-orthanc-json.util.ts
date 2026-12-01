/**
 * @file  update-orthanc-json.util.ts
 * @description Updates the Orthanc JSON configuration file.
 * @author Quest-Global
 */

import { promises as fs } from 'fs';
import { parse, stringify } from 'comment-json';
import { CONSTANT, loggerService } from '../../utilities';
import { ENVIRONMENT } from '../../configuration-manager';


/**
 * Apply the router's Orthanc API and DICOM access policy to every generated config.
 * The REST API is limited to localhost and intentionally has no password prompt. DICOM
 * requests remain restricted to configured calling AE titles and the configured called AE.
 */
export function applyOrthancSecuritySettings(parsed: any): void {
    parsed.HttpServerAddress = '127.0.0.1';
    parsed.AuthenticationEnabled = false;
    delete parsed.RegisteredUsers;
    parsed.RemoteAccessAllowed = false;

    parsed.DicomCheckCalledAet = true;
    parsed.DicomAlwaysAllowEcho = false;
    parsed.DicomAlwaysAllowStore = false;
    parsed.DicomAlwaysAllowFind = false;
    parsed.DicomAlwaysAllowGet = false;
    parsed.DicomAlwaysAllowMove = false;
}

/**
 * Updates the Orthanc JSON configuration file with the updated settings.
 * @param srcPath
 * @param destPath
 */
export async function updateOrthancJson(srcPath: string, destPath: string): Promise<void> {
    const raw = await fs.readFile(srcPath, 'utf8');

    let parsed: any;
    try {
        parsed = parse(raw, undefined, false);
    } catch (err) {
        throw new Error(`Invalid JSON in orthanc.json at ${srcPath}: ${err}`);
    }

    if (!parsed.LuaScriptsVariables) parsed.LuaScriptsVariables = {};

    const port = ENVIRONMENT.ORTHANC_MANAGER_PORT;
    if (!port) throw new Error('Missing ENVIRONMENT.ORTHANC_MANAGER_PORT');

    parsed.LuaScriptsVariables.RouterStableSeriesURL = `http://127.0.0.1:${port}${CONSTANT.ORTHANC.STABLE_SERIES_ENDPOINT}`;
    parsed.LuaScriptsVariables.OrthancSeriesExportFolder = ENVIRONMENT.ORTHANC_EXPORT_FOLDER_PATH;

    parsed.DicomAet = ENVIRONMENT.DICOM_AETITLE;
    parsed.DicomPort = ENVIRONMENT.DICOM_PORT;

    if (!parsed.Worklists) parsed.Worklists = {};

    parsed.Worklists.Enable = true;
    parsed.Worklists.Database = ENVIRONMENT.ORTHANC_WORKLIST_FOLDER_PATH;

    const dicomModalities = ENVIRONMENT.DICOM_MODALITIES;
    if (!dicomModalities || typeof dicomModalities !== 'object') {
        throw new Error('Missing or invalid DICOM_MODALITIES in configuration file.');
    }

    parsed.DicomModalities = {};
    for (const [key, value] of Object.entries(dicomModalities)) {
        if (Array.isArray(value) && value.length === 3 && typeof value[0] === 'string' && typeof value[1] === 'string' && typeof value[2] === 'number') {
            parsed.DicomModalities[key] = value;
        } else {
            loggerService.warn(`Skipping invalid DICOM modality entry for key "${key}": ${JSON.stringify(value)}`);
        }
    }

    if (Object.keys(parsed.DicomModalities).length === 0) {
        loggerService.warn('No DICOM modalities configured: every C-STORE, C-ECHO and C-FIND from a modality will be refused until DICOM_MODALITIES is set.');
    }

    applyOrthancSecuritySettings(parsed);

    await fs.writeFile(destPath, stringify(parsed, null, 2), 'utf8');
    loggerService.info(`Orthanc config prepared: ${srcPath} -> ${destPath}`);
}
