/**
 * @file  [dbUtil.ts]
 * @description Utility functions in DB
 * @author Quest-Global
 */

const BUSY = 'SQLITE_BUSY';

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
    const retries = opts.retries ?? 5;
    const base = opts.baseDelayMs ?? 50;

    for (let attempt = 0; ; attempt++) {
        try {
            return await fn();
        } catch (e: any) {
            const msg = String(e?.code || e?.message || '');
            if (attempt < retries && msg.includes(BUSY)) {
                const delay = base * Math.pow(2, attempt); // 50,100,200,400,800...
                await sleep(delay);
                continue;
            }
            throw e;
        }
    }
}
