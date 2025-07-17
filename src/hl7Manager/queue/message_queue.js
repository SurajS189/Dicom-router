/**
 * @file hl7Manager/queue/message_queue.js
 * @description Adds HL7 messages to queue.
 * @author Quest-Global 
 */

class MessageQueue {
    constructor() {
        this.queue = [];
        console.log("MessageQueue initialized.");
    }

    /**
     * Adds a message to the end of the queue.
     * @param {object} message - The message object to enqueue (e.g., parsed HL7 message).
     */
    enqueue(message) {
        this.queue.push(message);
        console.log(`MessageQueue: Message enqueued. Current queue size: ${this.queue.length}`);
    }

    /**
     * Removes and returns the message at the front of the queue.
     * @returns {object|undefined} The message object, or undefined if the queue is empty.
     */
    dequeue() {
        if (this.isEmpty()) {
            console.log("MessageQueue: Queue is empty, nothing to dequeue.");
            return undefined;
        }
        const message = this.queue.shift();
        console.log(`MessageQueue: Message dequeued. Current queue size: ${this.queue.length}`);
        return message;
    }

    /**
     * Checks if the queue is empty.
     * @returns {boolean} True if the queue is empty, false otherwise.
     */
    isEmpty() {
        return this.queue.length === 0;
    }

    /**
     * Returns the current size of the queue.
     * @returns {number} The number of messages in the queue.
     */
    size() {
        return this.queue.length;
    }
}

export default new MessageQueue(); // Export a singleton instance