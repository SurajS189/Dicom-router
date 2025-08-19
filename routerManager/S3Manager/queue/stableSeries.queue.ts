/**
 * @file  [stableSeries.queue.ts]
 * @description Orthanc message queue for queuing.
 * @author Quest-Global  
 */

import { stableSeriesData } from "../../orthancManager/ImageHandler/types/stableSeries.type";
import { fileURLToPath } from "url";
import { loggerService } from "../../utilities";
const __filename = fileURLToPath(import.meta.url);
const logger = loggerService.createLogger(__filename);


type Message = stableSeriesData; // We can replace 'object' with 'string' or a specific interface if we want

class OrthancStableSeriesQueue {
  private queue: Message[] = [];

  constructor() {
    logger.info("Orthanc-StableSeriesQueue initialized.");
  }

  /**
   * Adds a message to the end of the queue.
   * @param message - The message object to enqueue.
   */
  enqueue(message: Message): void {
    this.queue.push(message);
    logger.info(`Orthanc-StableSeriesQueue: Enqueued. Queue size: ${this.queue.length}`);
  }

  /**
   * Removes and returns the message at the front of the queue.
   * @returns The message object, or undefined if the queue is empty.
   */
  dequeue(): Message | undefined {
    if (this.isEmpty()) {
      logger.info(`Orthanc-StableSeriesQueue: Queue is empty, nothing to dequeue. (Time:${Date.now()})`);
      return undefined;
    }
    const message = this.queue.shift();
    logger.info(`Orthanc-StableSeriesQueue: Dequeued. Queue size: ${this.size()}`);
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

export default new OrthancStableSeriesQueue();