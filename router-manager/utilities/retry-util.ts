/**
 * @file  retry-util.ts
 * @description Wrap a function with retry logic.
 * @author Quest-Global
 */

import pRetry from 'p-retry';
import { CONSTANT } from '.';
// Imported directly rather than through the barrel: the barrel imports this file,
// and going back through it would deepen that cycle.
import loggerService from './logger';
import safeStringify from './safe-stringify';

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
        onFailedAttempt: ({ error, attemptNumber, retriesLeft }) => {
            // The REASON has to be in here. In a packaged build the logger is
            // file-only and console output is captured nowhere, so an attempt count
            // on its own leaves a production failure with no recoverable cause.
            // A server that answered gets its status and body attached, since that
            // is what distinguishes a rejected payload from an unreachable host.
            const { response } = error as Error & { response?: { status?: number; data?: unknown } };
            const detail = response
                ? `HTTP ${response.status} ${safeStringify(response.data).slice(0, CONSTANT.RETRY.MAX_ERROR_DETAIL_LENGTH)}`
                : error.message;

            loggerService.warn(`[${context}] Attempt ${attemptNumber} failed (${retriesLeft} retries left): ${detail}`);
        },
    });
}
