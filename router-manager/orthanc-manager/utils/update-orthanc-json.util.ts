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

    parsed.LuaScriptsVariables.RouterStableSeriesURL = `http://localhost:${port}${CONSTANT.ORTHANC.STABLE_SERIES_ENDPOINT}`;
    parsed.LuaScriptsVariables.OrthancSeriesExportFolder = ENVIRONMENT.ORTHANC_EXPORT_FOLDER_PATH;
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

    await fs.writeFile(destPath, stringify(parsed, null, 2), 'utf8');
    loggerService.info(`Orthanc config prepared: ${srcPath} -> ${destPath}`);
}
