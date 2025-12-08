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

// We are starting the process and is used in server.ts
setInterval(retriveWorklistData, ENVIRONMENT.MWL_RETRIVE_WORKLIST_PROCESS_INTERVAL_MS);
