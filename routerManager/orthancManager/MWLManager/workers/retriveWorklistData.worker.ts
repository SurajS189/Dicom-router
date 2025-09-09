/**
 * @file  [retriveWorklistData.worker.ts]
 * @description To retrive data from db to create worklist files.
 * @author Quest-Global  
 */

import { ENVIRONMENT } from "../../../configurationManager";
import { convertJsonToDicomJson } from "../controllers/mwl.controller";

let isProcessing = false;

//Periodically fetches worklist entries from the database that have not started.
async function retriveWorklistData() {
    if (isProcessing) return;
    isProcessing = true;

    try {
        // TODO: Add API call to get by status
        const worklists: Array<{ [key: string]: any }> = [];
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
setInterval(retriveWorklistData, ENVIRONMENT.MWL_RETRIVE_WORKLIST_PROCESS_INTERVAL_MS) 