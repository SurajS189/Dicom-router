/**
 * @file  [stableSeries.worker.ts]
 * @description Orthanc worker for stableSeries queue.
 * @author Quest-Global
 */

import { inspect } from 'util';
import { ENVIRONMENT } from '../../configurationManager';
import { CONSTANT, loggerService } from '../../utilities';
import { imagePushHandler } from '../processors/imagePushHandler.processor';
import stableSeriesQueue from '../queue/stableSeries.queue';
import { WorklistClient } from '../../apiManager';

// Parse retry count from environment/constant or default to 2
const parsedRetries = ENVIRONMENT.S3_UPLOAD_RETRY_COUNT;
const retryCount = parsedRetries !== undefined && Number.isFinite(parsedRetries) && parsedRetries >= 0 ? parsedRetries : 2;

// Flag to ensure only one process runs at a time
let isProcessing = false;

/**
 * Processes the stable series queue by sending stableSeries data to imagePush Handler.
 *
 * @returns {Promise<void>} Resolves once the current item (if any) is processed.
 */
async function processStableSeriesQueue() {
    if (isProcessing) return;
    const payload = stableSeriesQueue.dequeue();
    if (!payload) return;
    isProcessing = true;

    const { stableSeries, worklist } = payload;
    try {
        loggerService.info(`Processing seriesId: ${stableSeries?.seriesId}`);
        let innovxcareId: string | undefined;
        let response: any;
        worklist.studyDate = worklist?.studyDate != null ? new Date(worklist?.studyDate) : null;
        worklist.ascensionNumber = worklist?.ascensionNumber !== null ? String(worklist?.ascensionNumber) : undefined;
        worklist.numberOfImages = worklist?.numberOfImages !== '' ? String(worklist?.numberOfImages) : undefined;
        worklist.numberOfSeries = worklist?.numberOfSeries !== '' ? String(worklist?.numberOfSeries) : undefined;
        worklist.studyNumber = worklist?.studyNumber ? String(worklist?.studyNumber) : undefined;
        worklist.pacsSyncStatus = CONSTANT.PACS_SYNC_STATUS.STARTED;

        const accession = (worklist?.ascensionNumber || '').toString();

        if (accession.startsWith('SparkID_')) {
            let data = accession.split('_');
            if (data.length >= 2) {
                innovxcareId = data[1];
            }
            if (innovxcareId && stableSeries) {
                stableSeries.studyId = innovxcareId;
            }
            loggerService.info(`Accession '${accession}' recognized as Spark-origin. Skipping worklist creation.`);
            loggerService.info(`Already existing worklist, innovxcareId=${innovxcareId} assigned to stableSeries.studyId`);
        } else {
            // create worklist entry via API client
            loggerService.info('Creating worklist entry via WorklistClient.create()');
            response = await WorklistClient.create(worklist);
            innovxcareId = response?.id;
            if (innovxcareId && stableSeries) {
                stableSeries.studyId = innovxcareId;
                loggerService.info(`Worklist created, innovxcareId=${innovxcareId} assigned to stableSeries.studyId`);
            } else {
                loggerService.warn('WorklistClient.create() returned no id. stableSeries.studyId not set.');
            }
        }
        if(stableSeries){
            await imagePushHandler(stableSeries, retryCount);
        }
        loggerService.info(`Processed seriesId ${stableSeries?.seriesId} successfully.`);
    } catch (error) {
        loggerService.error(`Failed processing seriesId ${stableSeries?.seriesId}: ${inspect(error)}`);
    } finally {
        isProcessing = false;
    }
}

// We are starting the process and is used in server.ts
setInterval(processStableSeriesQueue, ENVIRONMENT.S3UPLOAD_PROCESS_INTERVAL_MS);
