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
 * Security settings applied to every generated Orthanc configuration (VAPT Nov-26 R-02, R-03, R1-5802).
 * They are forced here, not left to the shipped template, so an existing hand-edited orthanc.json is hardened too.
 *  - REST API: authentication on, one registered user for the router, no remote access (localhost only).
 *  - DICOM: store, echo, find, get and move are refused for calling AE titles that are not in DicomModalities,
 *    and the called AE title must match DicomAet.
 */
export function applyOrthancSecuritySettings(parsed: any): void {
    const username = ENVIRONMENT.ORTHANC_API_USERNAME;
    const password = ENVIRONMENT.ORTHANC_API_PASSWORD;
    if (!username || !password) {
        throw new Error('Missing ORTHANC_API_USERNAME or ORTHANC_API_PASSWORD; refusing to write an Orthanc configuration without authentication.');
    }

    parsed.AuthenticationEnabled = true;
    parsed.RegisteredUsers = { [username]: password };
    // R-04 (R1-5812): the Lua script sends this as X-API-Key to /orthanc-handler on the manager API.
    // Same per-router secret as the REST login, so there is no extra key to provision or store.
    parsed.LuaScriptsVariables = { ...(parsed.LuaScriptsVariables ?? {}), RouterWebhookKey: password };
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
    parsed.LuaScriptsVariables.RouterCloudUploadMode = ENVIRONMENT.DICOM_CLOUD_UPLOAD_MODE;
    parsed.LuaScriptsVariables.OrthancSeriesExportFolder = ENVIRONMENT.ORTHANC_EXPORT_FOLDER_PATH;
    parsed.LuaScriptsVariables.EnablePngConversion = ENVIRONMENT.ENABLE_PNG_CONVERSION === true;
    // The Lua script no longer creates folders (no shell), so the router creates the export folder.
    if (!ENVIRONMENT.ORTHANC_EXPORT_FOLDER_PATH) throw new Error('Missing ENVIRONMENT.ORTHANC_EXPORT_FOLDER_PATH');
    await fs.mkdir(ENVIRONMENT.ORTHANC_EXPORT_FOLDER_PATH, { recursive: true });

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
        throw new Error('DICOM_MODALITIES must contain at least one modality before Orthanc can start. With strict DICOM access enabled, an empty list rejects every modality connection. Confirm each configured AE title matches the modality calling AE title.');
    }

    applyOrthancSecuritySettings(parsed);

    await fs.writeFile(destPath, stringify(parsed, null, 2), 'utf8');
    loggerService.info(`Orthanc config prepared: ${srcPath} -> ${destPath}`);
}
