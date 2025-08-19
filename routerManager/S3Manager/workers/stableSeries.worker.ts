/**
 * @file  [stableSeries.worker.ts]
 * @description Orthanc worker for stableSeries queue.
 * @author Quest-Global  
 */

import { ENVIRONMENT } from "../../configurationManager";
import { loggerService } from "../../utilities";
import { imagePushHandler } from "../processors/imagePushHandler.processor";
import stableSeriesQueue from "../queue/stableSeries.queue";
import { fileURLToPath } from "url";
const __filename = fileURLToPath(import.meta.url);
const logger = loggerService.createLogger(__filename);

const parsedRetries = parseInt(ENVIRONMENT.S3.S3UPLOAD_RETRY_COUNT ?? "2", 10);
const retryCount = Number.isFinite(parsedRetries) && parsedRetries >= 0 ? parsedRetries : 2;

let isProcessing = false;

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