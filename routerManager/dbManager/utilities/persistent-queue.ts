/**
 * @file  [persistent-queue.ts]
 * @description Persistent message queue implementation used for queuing various message types across the application.
 * @author Quest-Global
 */

import PQueue from 'p-queue';
import { ENVIRONMENT } from '../../configurationManager';
import { CONSTANT, loggerService, safeStringify } from '../../utilities';
import crypto from 'crypto';
import { PersistentQueueItem } from '../../modelsManager';
import { getDb } from '../dbInfra/connection';
import { runWithRetry } from './run-with-retry';

export class PersistentQueue<T> {
    private queue: PQueue;
    private initialized = false;

    constructor(public queueName: string) {
        loggerService.info(`Queue initialized: ${queueName}`);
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

        const db = await getDb();
        const rows = await db.all(
            `
                SELECT id, payload, priority, retry_count
                FROM tb_message_queue
                WHERE queue_name = ?
                  AND status = 0
                  AND retry_count < ?
                ORDER BY priority DESC, id ASC
            `,
            [this.queueName, CONSTANT.QUEUE.RETRY_COUNT],
        );

        for (const row of rows) {
            const item: PersistentQueueItem<T> = {
                id: row.id,
                payload: JSON.parse(row.payload),
                priority: row.priority,
                retryCount: row.retry_count,
            };
            this.addToPQueue(item);
        }

        loggerService.info(`[${this.queueName}] Recovered ${rows.length} queued items from DB`);
    }

    /**
     * Adds a new item to the in-memory processing queue and asynchronously persists it
     * into the local SQLite database for crash-recovery durability.
     */
    async enqueue(item: T, priority?: number) {
        loggerService.info(`${this.queueName}: Enqueued with priority ${priority ?? 0}`);
        const id = crypto.randomUUID();

        // 1. Persist to DB
        await runWithRetry(async () => {
            const db = await getDb();
            await db.run(
                `INSERT INTO tb_message_queue (id, queue_name, payload, priority, status)
                 VALUES (?, ?, ?, ?, 0)`,
                [id, this.queueName, safeStringify(item), priority ?? 0],
            );
        });

        // 2. Add to p-queue immediately (fast)
        const tempItem: PersistentQueueItem<T> = {
            id,
            payload: item,
            priority: priority ?? null,
            retryCount: 0,
        };

        this.addToPQueue(tempItem);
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
        } catch (error: any) {
            loggerService.error(`Processing failed: ${error.message}`);

            if (item.id) {
                await this.incrementRetry(item.id, error.message);
            }
            throw error;
        }
    }

    /**
     * The user of this queue must override this.
     */
    async handle(_payload: T) {
        // eslint-disable-line no-unused-vars
        throw new Error(`handle() not implemented for queue ${this.queueName}`);
    }

    /**
     * Increments the retry counter for the specified queued item and stores the
     * associated error message in the database.
     */
    async incrementRetry(id: string, error: string) {
        await runWithRetry(async () => {
            const db = await getDb();
            await db.run(
                `UPDATE tb_message_queue 
                SET retry_count = retry_count + 1,
                    error_message = ?
                WHERE id = ?`,
                [error, id],
            );
        });
    }

    /**
     * Marks a queued item as successfully processed in the local SQLite database.
     */
    async markDone(id: string) {
        await runWithRetry(async () => {
            const db = await getDb();
            await db.run(`UPDATE tb_message_queue SET status = 1 WHERE id = ?`, [id]);
        });
    }

    /**
     * Delete processed messages older than retention period.
     */
    async cleanupOldMessages() {
        loggerService.info(`Starting cleanup of old messages in queue: ${this.queueName}`);
        const retentionDays = ENVIRONMENT.QUEUE_RETENTION_DAYS;

        await runWithRetry(async () => {
            const db = await getDb();
            await db.run(
                `
                DELETE FROM tb_message_queue 
                WHERE queue_name = ?
                AND created_at < datetime('now', ?)
                `,
                [this.queueName, `-${retentionDays} days`],
            );
        });
    }

    async drainAndShutdown() {
        loggerService.info(`[${this.queueName}] Draining queue...`);
    
        // Stop taking new tasks
        this.queue.pause();
    
        // Wait until:
        //   - no running tasks
        //   - queue is empty
        await this.queue.onEmpty();
        await this.queue.onIdle();
    
        loggerService.info(`[${this.queueName}] Shutdown complete.`);
    }
    
}
