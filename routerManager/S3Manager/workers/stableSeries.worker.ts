/**
 * @file  [stableSeries.worker.ts]
 * @description Orthanc worker for stableSeries queue.
 * @author Quest-Global  
 */

import { ENVIRONMENT } from "../../configurationManager";
import { imagePushHandler } from "../processors/imagePushHandler.processor";
import stableSeriesQueue from "../queue/stableSeries.queue";

const retryCount = parseInt(ENVIRONMENT.S3.S3UPLOAD_RETRY_COUNT ?? "2", 10) || 2;
let isProcessing = false;

async function processStableSeriesQueue() {
  if (isProcessing) return;
  const stableSeriesData = stableSeriesQueue.dequeue();
  if (!stableSeriesData) return;
  isProcessing = true;

  try {
    console.log(`Processing seriesId: ${stableSeriesData?.seriesId}`);
    await imagePushHandler(stableSeriesData, retryCount);
    console.log(`Processed seriesId ${stableSeriesData?.seriesId} successfully.`);
  } catch (error) {
    console.error(`Failed processing seriesId ${stableSeriesData?.seriesId}:`);
  } finally {
    isProcessing = false;
  }
}

// We are starting the process and is used in server.ts 
setInterval(processStableSeriesQueue, 1000) // every 1 second