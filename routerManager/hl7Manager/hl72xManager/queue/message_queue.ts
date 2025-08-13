/**
 * @file message_queue.ts
 * @description Adds HL7 messages to queue.
 * @author Quest-Global 
 */

import { fileURLToPath } from "url";
import { CONSTANT, loggerService } from "../../../utilities";
import { MessageQueueItem } from "../../types/message-queue.model";
const __filename = fileURLToPath(import.meta.url);
const logger = loggerService.createLogger(__filename);

class MessageQueue {
    private queue: MessageQueueItem[];

    constructor() {
        this.queue = [];
        logger.info("HL7MessageQueue initialized.");
    }

    /**
     * Adds a message to the end of the queue.
     * @param message - The MessageQueueItem object to enqueue (e.g., parsed HL7 message and response events).
     */
    enqueue(message: MessageQueueItem): void {
        this.queue.push(message);
        logger.info(`HL7MessageQueue: Message enqueued. Current queue size: ${this.queue.length}`);
    }

    /**
     * Removes and returns the message at the front of the queue.
     * @returns The message object, or undefined if the queue is empty.
     */
    dequeue(): MessageQueueItem | undefined {
        if (this.isEmpty()) {
            logger.info("HL7MessageQueue: Queue is empty, nothing to dequeue.");
            return;
        }
        const message = this.queue.shift();
        logger.info(`HL7MessageQueue: Message dequeued. Current queue size: ${this.queue.length}`);
        return message;
    }

    /**
     * Checks if the queue is empty.
     * @returns True if the queue is empty, false otherwise.
     */
    isEmpty(): boolean {
        return this.queue.length === CONSTANT.ZERO;
    }

    /**
     * Returns the current size of the queue.
     * @returns The number of messages in the queue.
     */
    size(): number {
        return this.queue.length;
    }
}

export default new MessageQueue(); // Export a singleton instance
