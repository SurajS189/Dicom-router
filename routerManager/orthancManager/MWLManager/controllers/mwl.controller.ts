/**
 * @file  [mwl.controller.ts]
 * @description The controller to receive dicom json to convert to txt and then to wl file in the worklist folder.
 * @author Quest-Global
 */

import { DicomJsonDataset, DicomPersonName, DicomSequenceItem, VR } from '../types/dicomJson.type';
import path from 'path';
import { execSaveFile } from '../utils/execSaveFile.util';
import { ENVIRONMENT } from '../../../configurationManager';
import { mapJsonToDicomJson } from '../utils/mapJsonToDicomJson.util';
import * as fsp from 'node:fs/promises';
import { constants } from 'node:fs';
import { WorklistClient } from '../../../apiManager';
import { CONSTANT, loggerService } from '../../../utilities';
import { WorklistService } from '../../../dbManager/services';
import { getDump2dcmPath } from '../../initOrthanc';
import { inspect } from 'util';
import { WorklistUpdateModel } from '../../../modelsManager/worklist.model';
import { worklistMapRepository } from '../../../dbManager/repository';

const getOrthancDir = path.dirname(ENVIRONMENT.ORTHANC_START_COMMAND_PATH || '');
const WORKLIST_FOLDER_PATH = path.join(getOrthancDir, ENVIRONMENT.WORKLIST_FOLDER_NAME || 'Worklists');

/**
 * Formats a DICOM tag string by adding parentheses and separating group and element.
 *
 * @param {string} tag - The DICOM tag (e.g., '00100010').
 * @returns {string} - Formatted DICOM tag (e.g., '(0010,0010)').
 */
function formatTag(tag: string): string {
    return `(${tag.slice(0, 4)},${tag.slice(4, 8)})`;
}

/**
 * Formats the value of a DICOM element based on its VR (Value Representation).
 *
 * @param {VR} vr - The VR type (e.g., 'PN', 'SQ', etc.).
 * @param {any[]} [value] - The value array of the DICOM element.
 * @returns {string | null} - Formatted string representation of the value.
 */
function formatValue(vr: VR, value?: any[]): string | null {
    if (!value || value.length === 0) return '(no value available)';
    if (vr === 'PN') {
        const formattedNames = value.map((person) => {
            if (typeof person === 'string') {
                return person;
            } else if (typeof person === 'object' && person !== null) {
                const pn = person as DicomPersonName;
                const parts = [pn.Alphabetic ?? '', pn.Ideographic ?? '', pn.Phonetic ?? ''].filter(Boolean);
                return parts.join('=');
            } else {
                return '(no value available)';
            }
        });

        return `[${formattedNames.join(', ')}]`;
    } else if (vr === 'SQ') {
        return ''; // Handled separately
    } else {
        return `[${value[0]}]`;
    }
}

// Returns indentation spaces for formatting the DICOM text output.
function indent(level = 1): string {
    return '  '.repeat(level);
}

/**
 * Converts a DICOM JSON dataset into an array of lines which can be used to save in .txt file.
 *
 * @param {DicomJsonDataset} dataset - The input DICOM JSON dataset.
 * @returns {Promise<string[]>} - Array of formatted lines representing the dataset.
 */
export async function convertJsonToTxt(dataset: DicomJsonDataset): Promise<string[]> {
    const lines: string[] = ['# Dicom-Data-Set'];

    for (const tag in dataset) {
        const element = dataset[tag];
        const { vr } = element;
        const value = element.Value;
        const tagLine = formatTag(tag);

        if (vr === 'SQ') {
            lines.push(`${tagLine} ${vr}`);
            const sequenceItems = value || [];

            sequenceItems.forEach((item) => {
                if (typeof item === 'object' && item !== null && !Array.isArray(item)) {
                    const dicomItem = item as DicomSequenceItem;
                    lines.push(`${indent(1)}(fffe,e000)`);
                    for (const innerTag in dicomItem) {
                        const innerElement = dicomItem[innerTag];
                        const innerVR = innerElement.vr;
                        const innerValue = innerElement.Value;
                        const innerTagLine = formatTag(innerTag);
                        const formatted = formatValue(innerVR, innerValue);

                        if (formatted === null) {
                            lines.push(`${indent(2)}${innerTagLine} ${innerVR} (no value available)`);
                        } else {
                            lines.push(`${indent(2)}${innerTagLine} ${innerVR} ${formatted}`);
                        }
                    }
                    lines.push(`${indent(1)}(fffe,e00d)`);
                } else {
                    // Optional: handle invalid or unexpected sequence item types
                    lines.push(`${indent(1)}(fffe,e000)`);
                    lines.push(`${indent(1)}(fffe,e00d)`);
                }
            });
            lines.push(`(fffe,e0dd)`);
        } else {
            const formatted = formatValue(vr, value);
            if (formatted === null) {
                lines.push(`${tagLine} ${vr} (no value available)`);
            } else {
                lines.push(`${tagLine} ${vr} ${formatted}`);
            }
        }
    }

    return lines;
}

/**
 * Converts a DICOM JSON dataset to .txt, then uses `dump2dcm` to convert it to .wl format.
 * Also updates the worklist status in the database.
 *
 * @param {DicomJsonDataset} dataset - The input DICOM JSON dataset.
 * @param {string} filename - The base name of the file to be saved.
 * @param {string} [folderPath] - Optional output folder path; defaults to configured path.
 * @returns {Promise<void>}
 */
export async function convertAndSaveDicomToTxt(dataset: DicomJsonDataset, filename: string, folderPath: string = WORKLIST_FOLDER_PATH): Promise<void> {
    const lines = await convertJsonToTxt(dataset);
    const content = lines.join('\n');

    const timestamp = Date.now().toString();

    const fileNameToSave = `${filename}_${timestamp}`;

    const fullPath = path.join(folderPath, `${fileNameToSave}.txt`);

    await fsp.mkdir(folderPath, { recursive: true });
    try {
        await fsp.writeFile(fullPath, content, 'utf-8');
        await convertTxtToWL(fullPath, WORKLIST_FOLDER_PATH);
        loggerService.info(`File saved to: ${fullPath}`);
        WorklistService.updateStatus(filename, CONSTANT.PACS_SYNC_STATUS.STARTED, 'Created Successfully');
        const studyInstanceUID = dataset[CONSTANT.DICOM_TAGS.STUDY_INSTANCE_UID]?.Value?.[0];
        if (!studyInstanceUID) {
            loggerService.warn(`studyInstanceUID is missing in DICOM dataset for worklist: ${filename}`);
        } else {
            await worklistMapRepository.insertOrUpdate(filename, studyInstanceUID as string);
        }
        const worklistUpdatePayload: WorklistUpdateModel = {
            pacsSyncStatus: CONSTANT.PACS_SYNC_STATUS.STARTED,
        };
        await WorklistClient.updateWorklistById(filename, worklistUpdatePayload);
    } catch (error) {
        loggerService.error(`Error writing file via execSaveFile: ${inspect(error)}`);
        WorklistService.updateStatus(filename, CONSTANT.PACS_SYNC_STATUS.SCHEDULED, 'Error writing file via execSaveFile:');
        throw error;
    }
}

/**
 * Converts a .txt DICOM dataset file to a .wl file using the `dump2dcm` utility.
 *
 * @param {string} inputFilePath - Path to the input .txt file.
 * @param {string} outputFolder - Destination folder for the .wl file.
 * @returns {Promise<string>} - Path to the generated .wl file.
 */
export async function convertTxtToWL(inputFilePath: string, outputFolder: string): Promise<string> {
    if (!inputFilePath.endsWith('.txt')) {
        throw new Error('Invalid input file. Expected a .txt file');
    }

    const fileName = `${path.basename(inputFilePath, '.txt')}.wl`;
    const outputPath = path.join(outputFolder, fileName);
    const command = getDump2dcmPath();
    loggerService.info(`Using dump2dcm at: ${command}`);
    await execSaveFile(command, [inputFilePath, outputPath]); // instead of command, use "dump2dcm" if dcmtk installed in system.
    return outputPath;
}

/**
 * Maps generic JSON data to a DICOM JSON dataset and converts it to a worklist file (.wl).
 *
 * @param {any} jsonData - The incoming non-DICOM JSON data.
 * @param {string} name - Name/ID used for the file.
 * @returns {Promise<void>}
 */
export async function convertJsonToDicomJson(jsonData: any, name: string): Promise<void> {
    const dicomJson = mapJsonToDicomJson(jsonData);
    const resp = await convertAndSaveDicomToTxt(dicomJson, name);
    return resp;
}

/**
 * Deletes worklist files (.wl and .txt) that match the given filename prefix.
 *
 * @param {string} fileName - The prefix of the files to delete.
 * @returns {Promise<void>}
 */
export async function deleteCompletedWorklists(fileName: string): Promise<void> {
    try {
        // Check if directory exists
        try {
            await fsp.access(WORKLIST_FOLDER_PATH, constants.F_OK);
        } catch {
            // No directory, nothing to delete
            return;
        }

        const files = await fsp.readdir(WORKLIST_FOLDER_PATH);

        for (const file of files) {
            const isMatch = file.startsWith(fileName) && (file.endsWith('.wl') || file.endsWith('.txt'));

            if (isMatch) {
                const fullPath = path.join(WORKLIST_FOLDER_PATH, file);

                try {
                    await safeUnlink(fullPath);
                    loggerService.info(`Deleted file: ${file}`);
                } catch (err) {
                    loggerService.error(`Failed to delete file ${file}: ${err}`);
                }
            }
        }
    } catch (error) {
        loggerService.error(`Error in deleteCompletedWorklists: ${error}`);
    }
}


/**
 * Safely deletes a file with retry + exponential backoff.
 * This helps on Windows where files may remain locked briefly.
 *
 * @param filePath - Absolute path to the file to delete.
 * @param retries - Number of retry attempts.
 * @param delayMs - Initial delay in milliseconds.
 */
async function safeUnlink(filePath: string, retries = 5, delayMs = 100): Promise<void> {
    for (let attempt = 1; attempt <= retries; attempt++) {
        try {
            await fsp.unlink(filePath);
            return;
        } catch (err: any) {
            if (attempt === retries) throw err;

            // Common Windows locked file error codes: EPERM, EBUSY, ENFILE, EMFILE
            const lockErrors = ['EPERM', 'EBUSY', 'ENFILE', 'EMFILE'];

            if (!lockErrors.includes(err.code)) {
                // Not a lock issue → rethrow immediately
                throw err;
            }

            // Wait before retrying
            await new Promise((res) => setTimeout(res, delayMs));
            delayMs *= 2; // Exponential backoff
        }
    }
}
