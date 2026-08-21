/**
 * @file  retry-util.ts
 * @description Wrap a function with retry logic.
 * @author Quest-Global
 */

import pRetry from 'p-retry';
import CONSTANT from './constant'; // import direct (NOT the barrel '.') to avoid a self-referential circular import that left CONSTANT undefined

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
    // Coerce to a valid number — config values arrive as strings (e.g. "3"), and pRetry
    // rejects anything that isn't a number/Infinity.
    const parsed = Number(retries);
    const retryCount = Number.isFinite(parsed) ? parsed : (Number(CONSTANT.API_RETRY_COUNT) || 3);
    return pRetry(fn, {
        retries: retryCount,
        onFailedAttempt: (error) => {
            console.warn(`[${context}] Attempt ${error.attemptNumber} failed. ${error.retriesLeft} retries left.`);
        },
    });
}
