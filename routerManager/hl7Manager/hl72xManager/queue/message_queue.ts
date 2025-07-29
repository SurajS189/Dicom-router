/**
 * @file message_queue.ts
 * @description Adds HL7 messages to queue.
 * @author Quest-Global 
 */

import { Message } from "node-hl7-client";
import { CONSTANT } from "../../../utilities";

class MessageQueue {
    private queue: Message[];

    constructor() {
        this.queue = [];
        console.log("HL7MessageQueue initialized.");
    }

    /**
     * Adds a message to the end of the queue.
     * @param message - The message object to enqueue (e.g., parsed HL7 message).
     */
    enqueue(message: Message): void {
        this.queue.push(message);
        console.log(`HL7MessageQueue: Message enqueued. Current queue size: ${this.queue.length}`);
    }

    /**
     * Removes and returns the message at the front of the queue.
     * @returns The message object, or undefined if the queue is empty.
     */
    dequeue(): Message | undefined {
        if (this.isEmpty()) {
            console.log("HL7MessageQueue: Queue is empty, nothing to dequeue.");
            return undefined;
        }
        const message = this.queue.shift();
        console.log(`HL7MessageQueue: Message dequeued. Current queue size: ${this.queue.length}`);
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
