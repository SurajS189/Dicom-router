/**
 * @file  [retriveWorklistData.worker.ts]
 * @description To retrive data from db to create worklist files.
 * @author Quest-Global  
 */

import worklistService from "../../../databaseManager/services/worklist-service";
import { CONSTANT } from "../../../utilities";
import { convertJsonToDicomJson } from "../controllers/mwl.controller";


let isProcessing = false;

//Periodically fetches worklist entries from the database that have not started.
async function retriveWorklistData() {
    if (isProcessing) return;
    isProcessing = true;

    try {
        const worklists = await worklistService.getByStatus(CONSTANT.EXAM_STATUS.NOT_STARTED, ['*'], 1);
        for (const item of worklists) {
            console.log(`Worklist data from db: `, item)
            convertJsonToDicomJson(item, item.id);
        }


    } catch (error) {
    } finally {
        isProcessing = false;
    }
}

// We are starting the process and is used in server.ts 
setInterval(retriveWorklistData, 5000) // every 5 second