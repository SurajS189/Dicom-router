/**
 * @file heartbeat-status.ts
 * @description In-memory status of each service, read by the heartbeat sender.
 *              A single failed poll does not mark a service down; only a long run of
 *              failures with no success does, so one network blip does not flap alerts.
 */

export type ServiceState = 'up' | 'down' | 'crashed' | 'stopped';

export interface ServiceStatus {
    serviceName: string;
    status: ServiceState;
    lastUptime?: string;
    message?: string;
}

const DEGRADED_AFTER_MS = 10 * 60 * 1000;
const MESSAGE_MAX_CHARS = 500;

interface Entry {
    lastOk: number;
    lastError: string;
}

const entries = new Map<string, Entry>();
// Time the last order reached the worklist. Sent as its own entry so the cloud validator needs no change.
let lastDataAt: number | null = null;

/** Called from the order funnel after an order is stored. */
export function markData(now = Date.now()): void {
    lastDataAt = now;
}

export function markOk(service: string, now = Date.now()): void {
    entries.set(service, { lastOk: now, lastError: '' });
}

export function markFail(service: string, err: unknown, now = Date.now()): void {
    const existing = entries.get(service);
    const message = err instanceof Error ? err.message : String(err);
    entries.set(service, { lastOk: existing?.lastOk ?? now, lastError: message.slice(0, MESSAGE_MAX_CHARS) });
}

export function snapshot(now = Date.now()): ServiceStatus[] {
    // The cloud validator rejects an empty message (Joi.string()), so message is only sent when there is one.
    const services: ServiceStatus[] = [...entries.entries()].map(([serviceName, entry]) => ({
        serviceName,
        status: now - entry.lastOk > DEGRADED_AFTER_MS ? 'down' : 'up',
        lastUptime: new Date(entry.lastOk).toISOString(),
        ...(entry.lastError ? { message: entry.lastError } : {}),
    }));
    if (lastDataAt === null) {
        return services;
    }
    return [...services, { serviceName: 'lastData', status: 'up', lastUptime: new Date(lastDataAt).toISOString() }];
}

/** Test helper: forget all state between test cases. */
export function resetStatus(): void {
    entries.clear();
    lastDataAt = null;
}
