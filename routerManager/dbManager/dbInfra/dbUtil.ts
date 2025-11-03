/**
 * @file  [dbUtil.ts]
 * @description Utility functions in DB
 * @author Quest-Global
 */

import { CONSTANT, loggerService } from '../../utilities';

const { LOCAL_DB } = CONSTANT;

function sleep(ms: number) {
    return new Promise(res => setTimeout(res, ms));
}

/**
 * Retries a DB operation on SQLITE_BUSY with exponential backoff.
 */
export async function runWithRetry<T>(
    fn: () => Promise<T>,
    opts: { retries?: number; baseDelayMs?: number } = {}
): Promise<T> {
    const retries = opts.retries ?? typeof LOCAL_DB.RETRY_COUNT === 'string' ? Number(LOCAL_DB.RETRY_COUNT) : LOCAL_DB.RETRY_COUNT;
    const base = opts.baseDelayMs ?? LOCAL_DB.DELAY;

    for (let attempt = 0; ; attempt++) {
        try {
            return await fn();
        } catch (e: any) {
            const msg = String(e?.code || e?.message || '');
            if (attempt < retries && msg.includes(LOCAL_DB.BUSY)) {
                const delay = base * Math.pow(2, attempt); // 50,100,200,400,800...
                loggerService.warn(`SQLITE_BUSY on attempt ${attempt + 1}, retrying in ${delay}ms`);
                await sleep(delay);
                continue;
            }
            throw e;
        }
    }
}
