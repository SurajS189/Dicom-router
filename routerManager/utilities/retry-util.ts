/**
 * @file  retry-util.ts
 * @description Wrap a function with retry logic.
 * @author Quest-Global  
 */

import pRetry from 'p-retry';
import { CONSTANT } from '.';

/**
 * Wrap a function with retry logic.
 * @param fn - The function to retry
 * @param retries - Number of retry attempts
 * @param context - Optional label for logging
 * @returns The result of the retried function
 */
export async function withRetry<T>(
    fn: () => Promise<T>,
    context: string = '',
    retries: number = CONSTANT.API_RETRY_COUNT
): Promise<T> {
    return pRetry(fn, {
        retries,
        onFailedAttempt: (error) => {
            console.warn(`[${context}] Attempt ${error.attemptNumber} failed. ${error.retriesLeft} retries left.`);
        },
    });
}
