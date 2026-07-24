/**
 * @file  trasher-queue.ts
 * @description Global PQueue instance used by the Trasher system to ensure that all cleanup jobs are executed in a strictly serialized manner.
 * @author Quest-Global
 */
import PQueue from 'p-queue';

export const trasherQueue = new PQueue({
    concurrency: 1, // Ensure jobs never overlap
    interval: 1000, // optional rate limit
    intervalCap: 1,
});
