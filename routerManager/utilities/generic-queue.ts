/**
 * @file  [generic-queue.ts]
 * @description Generic message queue implementation used for queuing various message types across the application.
 * @author Quest-Global
 */

export class GenericQueue<T> {
    protected queue: T[] = [];

    constructor(private name: string) {
        this.name = name;
        console.log(`${this.name} initialized.`);
    }

    /**
     * Adds an item to the end of the queue.
     * @param item - The item to enqueue.
     */
    enqueue(item: T): void {
        this.queue.push(item);
        console.log(`${this.name}: Enqueued. Queue size: ${this.queue.length}`);
    }

    /**
     * Removes and returns the item at the front of the queue.
     * @returns The dequeued item, or undefined if the queue is empty.
     */
    dequeue(): T | undefined {
        if (this.isEmpty()) {
            return undefined;
        }
        const item = this.queue.shift();
        console.log(`${this.name}: Dequeued. Queue size: ${this.queue.length}`);
        return item;
    }

    /**
     * Checks whether the queue is empty.
     * @returns True if the queue is empty, false otherwise.
     */
    isEmpty(): boolean {
        return this.queue.length === 0;
    }

    /**
     * Returns the number of items currently in the queue.
     * @returns The current queue size.
     */
    size(): number {
        return this.queue.length;
    }
}
