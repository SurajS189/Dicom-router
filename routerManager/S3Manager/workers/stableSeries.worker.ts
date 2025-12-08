/**
 * @file  [stableSeries.worker.ts]
 * @description Orthanc worker for stableSeries queue.
 * @author Quest-Global
 */

import { inspect } from 'util';
import { ENVIRONMENT } from '../../configurationManager';
import { loggerService } from '../../utilities';
import { imagePushHandler } from '../processors/imagePushHandler.processor';
import stableSeriesQueue from '../queue/stableSeries.queue';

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
    const stableSeriesData = stableSeriesQueue.dequeue();
    if (!stableSeriesData) return;
    isProcessing = true;

    try {
        loggerService.info(`Processing seriesId: ${stableSeriesData?.seriesId}`);
        await imagePushHandler(stableSeriesData, retryCount);
        loggerService.info(`Processed seriesId ${stableSeriesData?.seriesId} successfully.`);
    } catch (error) {
        loggerService.error(`Failed processing seriesId ${stableSeriesData?.seriesId}: ${inspect(error)}`);
    } finally {
        isProcessing = false;
    }
}

// We are starting the process and is used in server.ts
setInterval(processStableSeriesQueue, ENVIRONMENT.S3UPLOAD_PROCESS_INTERVAL_MS);
