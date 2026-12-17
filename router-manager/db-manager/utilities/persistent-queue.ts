/**
 * @file  [persistent-queue.ts]
 * @description Persistent message queue implementation used for queuing various message types across the application.
 * @author Quest-Global
 */

import PQueue from 'p-queue';
import { ENVIRONMENT } from '../../configuration-manager';
import { CONSTANT, loggerService, safeStringify } from '../../utilities';
import crypto from 'crypto';
import { PersistentQueueItem } from '../../models-manager';
import { runWithRetry } from './run-with-retry';
import knex from '../knex';

export type PersistentQueueOptions = {
    /** Attempts before an item is given up on. Default CONSTANT.QUEUE.RETRY_COUNT. */
    maxAttempts?: number;
    /** Upper bound on the linear backoff between attempts. Default: no cap. */
    maxBackoffMs?: number;
};

export class PersistentQueue<T> {
    private queue: PQueue;
    private readonly maxAttempts: number;
    private readonly maxBackoffMs: number;
    private initialized = false;
    /** Pending in-process re-attempts, so shutdown can cancel them. */
    private retryTimers = new Set<ReturnType<typeof setTimeout>>();

    constructor(public queueName: string, options: PersistentQueueOptions = {}) {
        loggerService.info(`Queue initialized: ${queueName}`);
        this.maxAttempts = options.maxAttempts ?? CONSTANT.QUEUE.RETRY_COUNT;
        this.maxBackoffMs = options.maxBackoffMs ?? Number.POSITIVE_INFINITY;
        this.queue = new PQueue({
            concurrency: ENVIRONMENT.QUEUE_CONCURRENCY,
            autoStart: true,
        });
    }

    /**
     * Load unprocessed items from DB after restart and enqueue them again.
     */
    async initialize() {
        if (this.initialized) return;
        this.initialized = true;

        const BATCH_SIZE = 500;
        let offset = 0;
        let totalRows = 0;

        try {
            while (true) {
                const rows = await knex('tb_message_queue')
                    .select('id', 'payload', 'priority', 'retry_count')
                    .where({
                        queue_name: this.queueName,
                        status: 0,
                    })
                    .andWhere('retry_count', '<', this.maxAttempts)
                    .orderBy([
                        { column: 'priority', order: 'desc' },
                        { column: 'id', order: 'asc' },
                    ])
                    .limit(BATCH_SIZE)
                    .offset(offset);

                if (rows.length === 0) break;
                totalRows += rows.length;

                for (const row of rows) {
                    try {
                        const item: PersistentQueueItem<T> = {
                            id: row.id,
                            payload: JSON.parse(row.payload),
                            priority: row.priority,
                            retryCount: row.retry_count,
                        };

                        this.addToPQueue(item);
                    } catch (error) {
                        loggerService.error(`[${this.queueName}] Failed to parse payload for id=${row.id}: ${error}`);
                        // mark as failed to avoid retry loop
                        await this.incrementRetry(row.id, 'Invalid JSON payload');
                    }
                }

                offset += BATCH_SIZE;
            }

            loggerService.info(`[${this.queueName}] Recovered ${totalRows} items from DB`);
        } catch (error) {
            loggerService.error(`[${this.queueName}] Failed to recover queued items: ${error}`);
            throw error;
        }
    }

    /**
     * Adds a new item to the in-memory processing queue and asynchronously persists it
     * into the local SQLite database for crash-recovery durability.
     */
    async enqueue(item: T, priority?: number) {
        loggerService.info(`${this.queueName}: Enqueued.`);
        const id = crypto.randomUUID();

        try {
            // 1. Persist to DB
            await runWithRetry(async() => {
                await knex('tb_message_queue').insert({
                    id,
                    queue_name: this.queueName,
                    payload: safeStringify(item),
                    priority: priority ?? 0,
                    status: 0,
                    retry_count: 0,
                });
            });

            // 2. Add to p-queue immediately (fast)
            const tempItem: PersistentQueueItem<T> = {
                id,
                payload: item,
                priority: priority ?? 0,
                retryCount: 0,
            };

            this.addToPQueue(tempItem);
        } catch (error) {
            loggerService.error(`${this.queueName}: Failed to enqueue item: ${error}`);
            throw error;
        }
    }

    /**
     * Add item to p-queue with priority.
     */
    private addToPQueue(item: PersistentQueueItem<T>) {
        this.queue.add(() => this.processItem(item), { priority: item.priority ?? 0 });
    }

    /**
     * Main processor — call your business logic here.
     */
    private async processItem(item: PersistentQueueItem<T>) {
        try {
            // the caller code still uses dequeue() but we don't need dequeue!
            // So we call the actual handler here:
            await this.handle(item.payload);

            // Mark as done
            if (item.id) await this.markDone(item.id);
            if (item.id) await this.scrubStoredPayload(item.id, item.payload);
        } catch (error: any) {
            const attempt = (item.retryCount ?? 0) + 1;
            loggerService.error(`[${this.queueName}] Processing failed on attempt ${attempt}/${this.maxAttempts}: ${error.message}`);

            if (item.id) {
                await this.incrementRetry(item.id, error.message);
            }

            // Re-attempt IN THIS PROCESS. The row stays status=0 either way, but before
            // this the only replay was initialize() at startup — so a failure that
            // outlived the handler's own retries sat untouched until the router was
            // restarted, which on an on-prem service can be days.
            if (attempt < this.maxAttempts) {
                const delayMs = Math.min(attempt * CONSTANT.QUEUE.RETRY_BACKOFF_MS, this.maxBackoffMs);
                loggerService.warn(`[${this.queueName}] Re-queuing ${item.id} in ${delayMs}ms (attempt ${attempt + 1}/${this.maxAttempts})`);

                const timer = setTimeout(() => {
                    this.retryTimers.delete(timer);
                    // Skip if we are shutting down; initialize() will replay it next boot.
                    if (this.queue.isPaused) return;
                    this.addToPQueue({ ...item, retryCount: attempt });
                }, delayMs);

                // Tracked so shutdown can cancel pending re-attempts instead of firing
                // them into a draining queue.
                this.retryTimers.add(timer);
                timer.unref?.();
                return;
            }

            loggerService.error(`[${this.queueName}] Item ${item.id} exhausted ${this.maxAttempts} attempts; it stays status=0 and will NOT be replayed (initialize() skips retry_count >= ${this.maxAttempts})`);
        }
    }

    /**
     * What stays stored once an item has succeeded (R-10, R1-5804). Finished rows (status 1) are never read
     * again (only status 0 rows are replayed), so by default nothing is kept: payloads hold patient data
     * (names in HL7/FHIR messages, orders, reports). Not called for items that run out of attempts:
     * those keep their payload so they can still be retried.
     */
    // eslint-disable-next-line no-unused-vars
    protected async scrubAfterDone(_payload: T): Promise<T | null> {
        return null;
    }

    /**
     * Writes the scrubbed payload back to the row. Never throws: a failed scrub is logged and the row is left as it was,
     * so it cannot make handle() run a second time.
     */
    private async scrubStoredPayload(id: string, payload: T) {
        try {
            const scrubbed = await this.scrubAfterDone(payload);
            await runWithRetry(async() => {
                await knex('tb_message_queue').where({ id }).update({ payload: safeStringify(scrubbed) });
            });
        } catch (error) {
            loggerService.error(`[${this.queueName}] Could not scrub patient data from item ${id}: ${error}`);
        }
    }

    /**
     * The user of this queue must override this.
     */
    // eslint-disable-next-line no-unused-vars
    async handle(_payload: T) {
        throw new Error(`handle() not implemented for queue ${this.queueName}`);
    }

    /**
     * Increments the retry counter for the specified queued item and stores the
     * associated error message in the database.
     */
    async incrementRetry(id: string, error: string) {
        await runWithRetry(async() => {
            await knex('tb_message_queue')
                .where({ id })
                .update({
                    retry_count: knex.raw('retry_count + 1'),
                    error_message: error,
                });
        });
    }

    /**
     * Marks a queued item as successfully processed in the local SQLite database.
     */
    async markDone(id: string) {
        await runWithRetry(async() => {
            await knex('tb_message_queue').where({ id }).update({ status: 1 });
        });
    }

    /**
     * Delete processed messages older than retention period.
     */
    async cleanupOldMessages() {
        loggerService.info(`Starting cleanup of old messages in queue: ${this.queueName}`);
        const retentionDays = ENVIRONMENT.QUEUE_RETENTION_DAYS;

        await runWithRetry(async() => {
            await knex('tb_message_queue')
                .where('queue_name', this.queueName)
                .andWhere('created_at', '<', knex.raw(`datetime('now', ? )`, [`-${retentionDays} days`]))
                .del();
        });
    }

    async drainAndShutdown() {
        loggerService.info(`[${this.queueName}] Draining queue...`);

        // Stop taking new tasks
        this.queue.pause();

        // Cancel scheduled re-attempts; their rows are still status=0, so initialize()
        // picks them up on the next boot.
        for (const timer of this.retryTimers) clearTimeout(timer);
        this.retryTimers.clear();

        // Wait until:
        //   - no running tasks
        //   - queue is empty
        await this.queue.onEmpty();
        await this.queue.onIdle();

        loggerService.info(`[${this.queueName}] Shutdown complete.`);
    }
}
