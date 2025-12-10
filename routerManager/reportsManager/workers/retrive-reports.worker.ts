/**
 * @file  [retriveWorklistData.worker.ts]
 * @description To retrive data from db to create worklist files.
 * @author Quest-Global
 */

import { ENVIRONMENT } from '../../configurationManager';
import { ReportService } from '../../dbManager/services';
import { loggerService } from '../../utilities';
import { inspect } from 'util';

let isProcessing = false;

//Periodically fetches reports entries from the database that have not started.
async function retriveReportsData() {
    if (isProcessing) return;
    isProcessing = true;

    try {
        await ReportService.fetchReports();
    } catch (error) {
        loggerService.error(`Error on retriveReportsData: ${inspect(error)}`);
    } finally {
        isProcessing = false;
    }
}

// We are starting the process and is used in server.ts
setInterval(retriveReportsData, ENVIRONMENT.REPORTS_RETRIVE_PROCESS_INTERVAL_MS);
