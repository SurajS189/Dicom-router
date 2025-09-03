/**
 * @file  retryUtil.ts
 * @description This module provides a utility function for retrying asynchronous operations.
 * @author Quest-Global
 */

import { CONSTANT } from ".";

export async function retry<T>(
    fn: () => Promise<T>,
    retryCount: number = CONSTANT.API_RETRY_COUNT,
    delay: number = CONSTANT.RETRY_DELAY_MS
): Promise<T> {
    for (let attempt = 0; attempt < retryCount; attempt++) {
        try {
            return await fn(); // Execute the function and return the result
        } catch (error) {
            console.error(`Attempt ${attempt + 1} failed: `, error);
            if (attempt < retryCount - 1) {
                await new Promise(resolve => setTimeout(resolve, delay));
            } else {
                throw error;
            }
        }
    }
    throw new Error('Retry attempts exhausted');
}
