/**
 * @file  update-orthanc-json.util.ts
 * @description Updates the Orthanc JSON configuration file.
 * @author Quest-Global
 */

import { promises as fs } from 'fs';
import * as path from 'path';
import { parse, stringify } from 'comment-json';
import { CONSTANT, loggerService } from '../../utilities';
import { ENVIRONMENT } from '../../configurationManager';

/**
 * Updates the Orthanc JSON configuration file with the updated settings.
 *
 * @param jsonPath - Path to orthanc.json
 */
export async function updateOrthancJson(jsonPath: string): Promise<void> {
    // Read the file as UTF-8 text
    const raw = await fs.readFile(jsonPath, 'utf8');

    let parsed: any;

    try {
        // Parse with comment preservation (false = preserve comments)
        parsed = parse(raw, undefined, false);
    } catch (err) {
        throw new Error(`Invalid JSON in orthanc.json at ${jsonPath}: ${err}`);
    }

    // Ensure LuaScriptsVariables exists
    if (!parsed.LuaScriptsVariables) parsed.LuaScriptsVariables = {};

    // Get the Orthanc manager port from environment
    const port = ENVIRONMENT.ORTHANC_MANAGER_PORT;
    if (!port) throw new Error('Missing ENVIRONMENT.ORTHANC_MANAGER_PORT');

    // Update LuaScriptsVariables
    parsed.LuaScriptsVariables.RouterStableSeriesURL = `http://localhost:${port}${CONSTANT.ORTHANC.STABLE_SERIES_ENDPOINT}`;
    parsed.LuaScriptsVariables.OrthancSeriesExportFolder = ENVIRONMENT.ORTHANC_EXPORT_FOLDER_PATH;

    const dicomModalities = ENVIRONMENT.DICOM_MODALITIES;
    if (!dicomModalities || typeof dicomModalities !== 'object') {
        throw new Error('Missing or invalid DICOM_MODALITIES in configuration file.');
    }

    // Replace or create DicomModalities while preserving the rest of the JSON
    parsed.DicomModalities = {};
    for (const [key, value] of Object.entries(dicomModalities)) {
        // Ensure each value is a tuple [string, string, number]
        if (Array.isArray(value) && value.length === 3 && typeof value[0] === 'string' && typeof value[1] === 'string' && typeof value[2] === 'number') {
            parsed.DicomModalities[key] = value;
        } else {
            loggerService.warn(`Skipping invalid DICOM modality entry for key "${key}": ${JSON.stringify(value)}`);
        }
    }

    // Write using an atomic, crash-safe file replacement while preserving comments and formatting
    await atomicWriteFile(jsonPath, stringify(parsed, null, 2));

    loggerService.info(`Orthanc config updated: ${jsonPath}`);
}

async function atomicWriteFile(filePath: string, data: string): Promise<void> {
    const dir = path.dirname(filePath);
    const base = path.basename(filePath);
    const tempPath = path.join(dir, `.${base}.tmp`);

    // Write temp file
    const handle = await fs.open(tempPath, 'w');
    try {
        await handle.writeFile(data, 'utf8');
        await handle.sync(); // flush to disk
    } finally {
        await handle.close();
    }

    // Atomically replace original
    await fs.rename(tempPath, filePath);
}
