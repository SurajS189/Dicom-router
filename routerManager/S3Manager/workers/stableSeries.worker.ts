/**
 * @file  [stableSeries.worker.ts]
 * @description Orthanc worker for stableSeries queue.
 * @author Quest-Global  
 */

import { ENVIRONMENT } from "../../configurationManager";
import { CONSTANT, loggerService } from "../../utilities";
import { imagePushHandler } from "../processors/imagePushHandler.processor";
import stableSeriesQueue from "../queue/stableSeries.queue";
import { fileURLToPath } from "url";
const __filename = fileURLToPath(import.meta.url);
const logger = loggerService.createLogger(__filename);

// Parse retry count from environment or default to 2
const parsedRetries = parseInt(ENVIRONMENT.S3_UPLOAD_RETRY_COUNT ?? CONSTANT.S3_UPLOAD_RETRY_COUNT, 10);
const retryCount = Number.isFinite(parsedRetries) && parsedRetries >= 0 ? parsedRetries : 2;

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
    logger.info(`Processing seriesId: ${stableSeriesData?.seriesId}`);
    await imagePushHandler(stableSeriesData, retryCount);
    logger.info(`Processed seriesId ${stableSeriesData?.seriesId} successfully.`);
  } catch (error) {
    logger.error(`Failed processing seriesId ${stableSeriesData?.seriesId}:`);
  } finally {
    isProcessing = false;
  }
}

// We are starting the process and is used in server.ts 
setInterval(processStableSeriesQueue, 1000) // every 1 second