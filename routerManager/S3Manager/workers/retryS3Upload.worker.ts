/**
 * @file [retryS3Upload.worker.ts]
 * @description Worker for handling failed uploads.
 * @author Quest-Global
 */

import retryS3UploadQueue from '../queue/retryS3Upload.queue';
import { imagePushHandler } from '../processors/imagePushHandler.processor';
import { ENVIRONMENT } from '../../configurationManager';
import { loggerService } from '../../utilities';
import { inspect } from 'util';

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
        loggerService.info(`Retry Processing seriesId: ${stableSeriesData?.seriesId}`);
        await imagePushHandler(stableSeriesData, remainingRetries - 1);
        loggerService.info(`[RetryUploadWorker] Successfully retried upload for: ${seriesId}`);
    } catch (error) {
        if (remainingRetries > 1) {
            retryS3UploadQueue.enqueue({ ...stableSeriesData, retries: remainingRetries - 1 });
            loggerService.warn(`[RetryUploadWorker] Re-enqueued seriesId ${seriesId} with retries left: ${remainingRetries - 1}`);
        } else {
            loggerService.error(`[RetryUploadWorker] Final retry failed for seriesId ${seriesId}: ${inspect(error)}`);
        }
    } finally {
        isRetryUploadProcessing = false;
    }
}

// Trigger in intervals
setInterval(processRetryUploadQueue, ENVIRONMENT.S3UPLOAD_RETRY_PROCESS_INTERVAL_MS);
