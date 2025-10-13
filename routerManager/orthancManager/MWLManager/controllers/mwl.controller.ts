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
import { CONSTANT } from '../../../utilities';
import { WorklistClient } from '../../../apiManager';
import * as fsp from 'node:fs/promises';
import * as os from 'os';
import { access, copyFile, chmod } from 'fs/promises';
import { constants as FS } from 'node:fs';

const WORK_LIST_FOLDER_PATH = ENVIRONMENT.ORTHANC_WORKLIST_PATH || '';
const PACKAGE = CONSTANT.PACKAGE;

/**
 * Ensure the platform-specific `dump2dcm` binary exists on disk and is executable.
 * Works in both dev (node) and packaged (`pkg`) runtimes.
 */
export async function ensureExecutableOnDisk(): Promise<string> {
    // packaged? (true when running from a `pkg` binary)
    const isPackaged = !!(process as any).pkg;

    // app root folder (real filesystem path)
    const baseDir = isPackaged
        ? path.dirname(process.execPath)
        : path.resolve(__dirname, '../..');

    // pick the right binary name per platform
    const binName =
    process.platform === PACKAGE.PLATFORM.MAC ? 'dump2dcm-macos' :
        process.platform === PACKAGE.PLATFORM.LINUX  ? 'dump2dcm-linux' :
            process.platform === PACKAGE.PLATFORM.WINDOWS  ? 'dump2dcm-win.exe' :
                'dump2dcm'; // fallback

    // candidate path when the binary is emitted to disk (dev or packaged w/ assets)
    const emittedPath = path.join(baseDir, 'bin', binName);

    try {
    // if it exists and is executable, use it
        await access(emittedPath, FS.X_OK);
        return emittedPath;
    } catch {
    // otherwise, try to copy from within the snapshot/bundle to a temp file
    // (works whether bundled by `pkg` or just present alongside sources)
        const bundledPath = path.resolve(__dirname, '../bin', binName);
        const tempOut = path.join(os.tmpdir(), binName);

        await copyFile(bundledPath, tempOut);

        if (process.platform !== PACKAGE.PLATFORM.WINDOWS) {
            await chmod(tempOut, 0o755);
        }

        return tempOut;
    }
}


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
                const parts = [
                    pn.Alphabetic ?? '',
                    pn.Ideographic ?? '',
                    pn.Phonetic ?? ''
                ].filter(Boolean);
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
        const {vr} = element;
        const value = element.Value;
        const tagLine = formatTag(tag);

        if (vr === 'SQ') {
            lines.push(`${tagLine} ${vr}`);
            const sequenceItems = value || [];

            sequenceItems.forEach((item) => {
                if (typeof item === 'object' && item !== null && !Array.isArray(item)) {
                    const dicomItem = item as DicomSequenceItem;
                    lines.push(`${indent(1)  }(fffe,e000)`);
                    for (const innerTag in dicomItem) {
                        const innerElement = dicomItem[innerTag];
                        const innerVR = innerElement.vr;
                        const innerValue = innerElement.Value;
                        const innerTagLine = formatTag(innerTag);
                        const formatted = formatValue(innerVR, innerValue);

                        if (formatted === null) {
                            lines.push(`${indent(2)  }${innerTagLine} ${innerVR} (no value available)`);
                        } else {
                            lines.push(`${indent(2)  }${innerTagLine} ${innerVR} ${formatted}`);
                        }
                    }
                    lines.push(`${indent(1)  }(fffe,e00d)`);
                } else {
                    // Optional: handle invalid or unexpected sequence item types
                    lines.push(`${indent(1)  }(fffe,e000)`);
                    lines.push(`${indent(1)  }(fffe,e00d)`);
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
export async function convertAndSaveDicomToTxt(
    dataset: DicomJsonDataset,
    filename: string,
    folderPath: string = WORK_LIST_FOLDER_PATH
): Promise<void> {
    const lines = await convertJsonToTxt(dataset);
    const content = lines.join('\n');

    const timestamp = Date.now().toString();

    const fileNameToSave = filename || timestamp;
    const fullPath = path.join(folderPath, `${fileNameToSave}.txt`);

    await fsp.mkdir(folderPath, { recursive: true });
    try {
        await fsp.writeFile(fullPath, content, 'utf-8');
        await convertTxtToWL(fullPath, WORK_LIST_FOLDER_PATH);
        console.log(`File saved to: ${fullPath}`);
    } catch (err) {
        console.error('Error writing file via execSaveFile:', err);
        throw err;
    }

    try {
        await WorklistClient.updateStatusById(filename, CONSTANT.EXAM_STATUS.SCHEDULED);
    } catch (error) {
        console.error(`Error updating status in DB for worklist id: ${filename}`, error);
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

    const fileName = `${path.basename(inputFilePath, '.txt')  }.wl`;
    const outputPath = path.join(outputFolder, fileName);
    const command = await ensureExecutableOnDisk();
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
