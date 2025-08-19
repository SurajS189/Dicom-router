/**
 * @file  [mwl.controller.ts]
 * @description The controller to receive dicom json to convert to txt and then to wl file in the worklist folder.
 * @author Quest-Global  
 */

import { DicomJsonDataset, DicomPersonName, DicomSequenceItem, VR } from '../types/dicomJson.type';
import path from 'path';
import fs from 'fs/promises';
import { fileURLToPath } from 'url';
import { execSaveFile } from '../utils/execSaveFile.util';
import ENVIRONMENT from '../../../configurationManager/environment';
import worklistService from '../../../databaseManager/services/worklist-service';
import { CONSTANT, loggerService } from '../../../utilities';
import { mapJsonToDicomJson } from '../utils/mapJsonToDicomJson.util';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const logger = loggerService.createLogger(__filename);

const binDir = path.resolve(__dirname, '../bin');
const command = path.resolve(binDir, 'dump2dcm-macos');

const workListFolderPath = ENVIRONMENT.ORTHANC_WORKLIST_PATH || "./output";

function formatTag(tag: string): string {
  return `(${tag.slice(0, 4)},${tag.slice(4, 8)})`;
}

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

function indent(level = 1): string {
  return '  '.repeat(level);
}

export async function convertJsonToTxt(dataset: DicomJsonDataset): Promise<string[]> {
  const lines: string[] = ['# Dicom-Data-Set'];

  for (const tag in dataset) {
    const element = dataset[tag];
    const vr = element.vr;
    const value = element.Value;
    const tagLine = formatTag(tag);

    if (vr === 'SQ') {
      lines.push(`${tagLine} ${vr}`);
      const sequenceItems = value || [];

      sequenceItems.forEach((item) => {
        if (typeof item === 'object' && item !== null && !Array.isArray(item)) {
          const dicomItem = item as DicomSequenceItem;
          lines.push(indent(1) + `(fffe,e000)`);
          for (const innerTag in dicomItem) {
            const innerElement = dicomItem[innerTag];
            const innerVR = innerElement.vr;
            const innerValue = innerElement.Value;
            const innerTagLine = formatTag(innerTag);
            const formatted = formatValue(innerVR, innerValue);

            if (formatted === null) {
              lines.push(indent(2) + `${innerTagLine} ${innerVR} (no value available)`);
            } else {
              lines.push(indent(2) + `${innerTagLine} ${innerVR} ${formatted}`);
            }
          }
          lines.push(indent(1) + `(fffe,e00d)`);
        } else {
          // Optional: handle invalid or unexpected sequence item types
          lines.push(indent(1) + `(fffe,e000)`);
          lines.push(indent(1) + `(fffe,e00d)`);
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

export async function convertAndSaveDicomToTxt(
  dataset: DicomJsonDataset,
  filename: string,
  folderPath: string = workListFolderPath
): Promise<void> {
  const lines = await convertJsonToTxt(dataset);
  const content = lines.join('\n');

  const timestamp = Date.now().toString();

  const fileNameToSave = filename || timestamp;
  const fullPath = path.join(folderPath, `${fileNameToSave}.txt`);

  await fs.mkdir(folderPath, { recursive: true });
  try {
    await fs.writeFile(fullPath, content, 'utf-8');
    await convertTxtToWL(fullPath, workListFolderPath);
    logger.info(`File saved to: ${fullPath}`);
  } catch (err) {
    logger.error('Error writing file via execSaveFile:', err);
    throw err;
  }

  try {
    await worklistService.updateStatusById(filename, CONSTANT.EXAM_STATUS.SCHEDULED);
  } catch (error) {
    logger.error(`Error updating status in DB for worklist id: ${filename}`, error);
  }
}

export async function convertTxtToWL(inputFilePath: string, outputFolder: string): Promise<string> {
  if (!inputFilePath.endsWith('.txt')) {
    throw new Error('Invalid input file. Expected a .txt file');
  }

  const fileName = path.basename(inputFilePath, '.txt') + '.wl';
  const outputPath = path.join(outputFolder, fileName);
  await execSaveFile(command, [inputFilePath, outputPath]); // instead of command, use "dump2dcm" if dcmtk installed in system.
  return outputPath;
}


export async function convertJsonToDicomJson(jsonData: any, name: string): Promise<void> {
  const dicomJson = mapJsonToDicomJson(jsonData);
  const resp = await convertAndSaveDicomToTxt(dicomJson, name);
  return resp;
}