/**
 * @file [retryS3Upload.worker.ts]
 * @description Worker for handling failed uploads.
 * @author Quest-Global  
 */

import retryS3UploadQueue from "../queue/retryS3Upload.queue";
import { imagePushHandler } from "../processors/imagePushHandler.processor";
import { fileURLToPath } from "url";
import { loggerService } from "../../utilities";
const __filename = fileURLToPath(import.meta.url);
const logger = loggerService.createLogger(__filename);

// Flag to ensure only one retry process runs at a time
let isRetryUploadProcessing = false;

/**
 * Processes the retry upload queue for failed DICOM uploads.
 *
 * @returns {Promise<void>} A Promise that resolves when processing completes.
 */
async function processRetryUploadQueue() {
    if (isRetryUploadProcessing) return;
    const stableSeriesData = retryS3UploadQueue.dequeue();
    if (!stableSeriesData) return;

    const { seriesId, retries = 0 } = stableSeriesData;
    const remainingRetries = retries ?? 0; // Fallback to 0 if undefined
    isRetryUploadProcessing = true;

    try {
        logger.info(`Retry Processing seriesId: ${stableSeriesData?.seriesId}`);
        await imagePushHandler(stableSeriesData, remainingRetries - 1);
        logger.info(`[RetryUploadWorker] Successfully retried upload for: ${seriesId}`);
    } catch (error) {
        if (remainingRetries > 1) {
            retryS3UploadQueue.enqueue({ ...stableSeriesData, retries: remainingRetries - 1 });
            logger.warn(`[RetryUploadWorker] Re-enqueued seriesId ${seriesId} with retries left: ${remainingRetries - 1}`);
        } else {
            logger.error(`[RetryUploadWorker] Final retry failed for seriesId ${seriesId}`);
        }
    } finally {
        isRetryUploadProcessing = false;
    }
}

// Trigger every 5 seconds
setInterval(processRetryUploadQueue, 5000);
