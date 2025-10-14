/**
 * @file  [retriveWorklistData.worker.ts]
 * @description To retrive data from db to create worklist files.
 * @author Quest-Global
 */

import { ENVIRONMENT } from '../../../configurationManager';
import { WorklistClient } from '../../../apiManager';
import { CONSTANT } from '../../../utilities';
import { convertJsonToDicomJson } from '../controllers/mwl.controller';
import { upsertFromCloud } from '../../../dbManager/worklistMgr/upsert';
import { getAllPendingItems } from '../../../dbManager/worklistMgr/mwl';

let isProcessing = false;

//Periodically fetches worklist entries from the database that have not started.
async function retriveWorklistData() {
    if (isProcessing) return;
    isProcessing = true;

    try {
        const worklists = await WorklistClient.getByStatus(CONSTANT.EXAM_STATUS.NOT_STARTED);
        if (worklists?.data) {
            worklists?.data.forEach(upsertFromCloud);

            const PendingWorklists = await getAllPendingItems();
            for (const item of PendingWorklists) {
                convertJsonToDicomJson(item, item?.id);
            }
        }

    } catch (error) {
        console.log('Error on retriveWorklistData', error);
    } finally {
        isProcessing = false;
    }
}

// We are starting the process and is used in server.ts
setInterval(retriveWorklistData, ENVIRONMENT.MWL_RETRIVE_WORKLIST_PROCESS_INTERVAL_MS);
