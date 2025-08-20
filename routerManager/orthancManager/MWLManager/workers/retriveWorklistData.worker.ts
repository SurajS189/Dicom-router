/**
 * @file  [retriveWorklistData.worker.ts]
 * @description To retrive data from db to create worklist files.
 * @author Quest-Global  
 */

import worklistService from "../../../databaseManager/services/worklist-service";
import { CONSTANT, loggerService } from "../../../utilities";
import { convertJsonToDicomJson } from "../controllers/mwl.controller";
import { fileURLToPath } from "url";
const __filename = fileURLToPath(import.meta.url);
const logger = loggerService.createLogger(__filename);


let isProcessing = false;

//Periodically fetches worklist entries from the database that have not started.
async function retriveWorklistData() {
    if (isProcessing) return;
    isProcessing = true;

    try {
        const worklists = await worklistService.getByStatus(CONSTANT.EXAM_STATUS.NOT_STARTED, ['*'], 1);
        for (const item of worklists) {
            logger.info(`Worklist data from db: `, item)
            convertJsonToDicomJson(item, item.id);
        }


    } catch (error) {
    } finally {
        isProcessing = false;
    }
}

// We are starting the process and is used in server.ts 
setInterval(retriveWorklistData, 5000) // every 5 second