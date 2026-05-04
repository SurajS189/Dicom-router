/**
 * @file  [retrieve-reports.worker.ts]
 * @description To retrieve reports data from database and queue them for processing.
 * @author Quest-Global
 */

import { ENVIRONMENT } from '../../configuration-manager';
import { ReportService } from '../../db-manager/services';
import { loggerService } from '../../utilities';
import { inspect } from 'util';

let isProcessing = false;

//Periodically fetches reports entries from the database that have not started.
async function retrieveReportsData() {
    if (isProcessing) return;
    isProcessing = true;

    try {
        await ReportService.fetchReports();
    } catch (error) {
        loggerService.error(`Error on retrieveReportsData: ${inspect(error)}`);
    } finally {
        isProcessing = false;
    }
}

// We are starting the process and is used in server.ts
setInterval(retrieveReportsData, ENVIRONMENT.REPORTS_RETRIVE_PROCESS_INTERVAL_MS);
