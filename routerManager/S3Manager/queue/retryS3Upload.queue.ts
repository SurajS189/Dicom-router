/**
 * @file  [retryS3Upload.queue.ts]
 * @description Orthanc message queue for queuing failed S3 Uploads.
 * @author Quest-Global  
 */

import { stableSeriesData } from "../../orthancManager/ImageHandler/types/stableSeries.type";
import { fileURLToPath } from "url";
import { loggerService } from "../../utilities";
const __filename = fileURLToPath(import.meta.url);
const logger = loggerService.createLogger(__filename);


type RetryS3UploadMessage = stableSeriesData;

class RetryS3UploadQueue {
  private queue: RetryS3UploadMessage[] = [];

  constructor() {
    logger.info("Orthanc-RetryS3UploadQueue for retryUpload initialized.");
  }

  /**
   * Adds a message to the end of the queue.
   * @param message - The message object to enqueue.
   */
  enqueue(message: RetryS3UploadMessage): void {
    this.queue.push(message);
    logger.info(`Orthanc-RetryS3UploadQueue: Enqueued. Queue size: ${this.size()}`);
  }

  /**
   * Removes and returns the message at the front of the queue.
   * @returns The message object, or undefined if the queue is empty.
   */
  dequeue(): RetryS3UploadMessage | undefined {
    if (this.isEmpty()) {
      logger.info(`Orthanc-RetryS3UploadQueue: Queue is empty, nothing to dequeue. (Time:${Date.now()})`);
      return undefined;
    }
    const message = this.queue.shift();
    logger.info(`Orthanc-RetryS3UploadQueue: Dequeued. Queue size: ${this.size()}`);
    return message;
  }

  /**
   * Checks if the queue is empty.
   * @returns True if the queue is empty, false otherwise.
   */
  isEmpty(): boolean {
    return this.queue.length === 0;
  }

  /**
   * Returns the current size of the queue.
   * @returns The number of messages in the queue.
   */
  size(): number {
    return this.queue.length;
  }
}

export default new RetryS3UploadQueue();