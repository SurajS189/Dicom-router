/**
 * @file  vendor-poll.worker.ts
 * @description Interval poller for REST vendors.
 *
 * Exposes an explicit start function rather than a module-scope setInterval, so
 * wiring it into index.ts is a visible, deliberate step.
 */

import { inspect } from 'util';
import { CONSTANT, loggerService } from '../../utilities';
import { getVendorApiSources, pollAllVendors } from '../services/vendor-order.service';

let isProcessing = false;
let timer: ReturnType<typeof setInterval> | undefined;

async function tick(): Promise<void> {
    // Skip rather than overlap: a slow vendor must not stack up polls.
    if (isProcessing) {
        loggerService.info('VENDOR-API: previous poll still running, skipping this tick');
        return;
    }
    isProcessing = true;
    try {
        await pollAllVendors();
    } catch (error) {
        loggerService.error(`VENDOR-API: poll failed: ${inspect(error)}`);
    } finally {
        isProcessing = false;
    }
}

/** Start polling. No-op when no VENDOR_API source is configured. */
export function startVendorApiPolling(): void {
    const sources = getVendorApiSources();
    if (!sources.length) {
        loggerService.info('VENDOR-API: no VENDOR_API source configured — poller not started');
        return;
    }

    const intervalMs = sources[0].POLL_INTERVAL_MS ?? CONSTANT.VENDOR_API.POLL_INTERVAL_MS;
    loggerService.info(`VENDOR-API: starting poller for ${sources.map((s) => s.VENDOR).join(', ')} every ${intervalMs}ms`);

    void tick(); // poll immediately rather than waiting a full interval
    timer = setInterval(() => void tick(), intervalMs);
}

export function stopVendorApiPolling(): void {
    if (timer) clearInterval(timer);
    timer = undefined;
}
