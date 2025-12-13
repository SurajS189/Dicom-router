/**
 * @file  [retriveWorklistData.worker.ts]
 * @description To retrive data from db to create worklist files.
 * @author Quest-Global
 */

import { ENVIRONMENT } from '../../../configurationManager';
import { convertJsonToDicomJson } from '../controllers/mwl.controller';
import worklistService from '../../../dbManager/services/worklist-service';
import { inspect } from 'util';
import { loggerService } from '../../../utilities';
import path from 'path';
import * as fsp from 'node:fs/promises';
import { constants } from 'node:fs';

const getOrthancDir = path.dirname(ENVIRONMENT.ORTHANC_START_COMMAND_PATH || '');
const WORKLIST_FOLDER_PATH = path.join(getOrthancDir, ENVIRONMENT.WORKLIST_FOLDER_NAME || 'Worklists');

// Threshold is got from environment or defaults to two weeks.
const MWL_FILE_AGE_THRESHOLD_DAYS = ENVIRONMENT.MWL_FILE_AGE_THRESHOLD_DAYS ?? 14;
let isProcessing = false;

//Periodically fetches worklist entries from the database that have not started.
async function retriveWorklistData() {
    if (isProcessing) return;
    isProcessing = true;

    try {
        const pendingWorklists = await worklistService.fetchPendingWorklists();

        if (Array.isArray(pendingWorklists)) {
            for (const item of pendingWorklists) {
                convertJsonToDicomJson(item, item?.id);
            }
        }
    } catch (error) {
        loggerService.error(`Error on retriveWorklistData: ${inspect(error)}`);
    } finally {
        isProcessing = false;
    }
}

/**
 * Deletes old MWL (Modality Worklist) files from the worklist directory
 * based on the configured age threshold.
 */
export async function cleanupOldWorklistFiles() {
    try {
        const now = Date.now();

        try {
            // Check if the directory exists
            await fsp.access(WORKLIST_FOLDER_PATH, constants.F_OK);
        } catch {
            // Directory does not exist, nothing to clean.
            return;
        }

        const files = await fsp.readdir(WORKLIST_FOLDER_PATH);
        const deletionTasks = [];

        for (const file of files) {
            const fullPath = path.join(WORKLIST_FOLDER_PATH, file);

            // Extract timestamp from filename: name_timestamp
            const parts = file.split('_');
            const timestampString = parts[parts.length - 1]; // after last underscore

            // Remove extension if exists
            const timestamp = parseInt(timestampString.split('.')[0]);

            if (isNaN(timestamp)) {
                loggerService.warn(`Skipping file without timestamp: ${file}`);
                continue;
            }

            const ageInDays = (now - timestamp) / (1000 * 60 * 60 * 24);
            if (ageInDays > MWL_FILE_AGE_THRESHOLD_DAYS) {
                deletionTasks.push(
                    fsp.unlink(fullPath)
                        .then(() => {
                            loggerService.info(`Deleted old worklist file: ${file}`);
                        })
                );
            }
        }

        const results = await Promise.allSettled(deletionTasks);
        for (const result of results) {
            if (result.status === 'rejected') {
                loggerService.error(`File deletion failed: ${inspect(result.reason)}`);
            }
        }
    } catch (error) {
        loggerService.error(`Error in cleanupOldWorklistFiles: ${error}`);
    }
}

// We are starting the process and is used in server.ts
setInterval(retriveWorklistData, ENVIRONMENT.MWL_RETRIVE_WORKLIST_PROCESS_INTERVAL_MS);

// Schedule cleanup of old worklist files
setInterval(cleanupOldWorklistFiles, ENVIRONMENT.MWL_CLEANUP_OLD_FILES_PROCESS_INTERVAL_MS);
