/**
 * @file  persistent-queue-item.model.ts
 * @description Defines Persistent queue item model.
 * @author Quest-Global
 */

export type PersistentQueueItem<T> = {
    id: string;
    payload: T;
    priority: number | null;
    retryCount: number;
};
