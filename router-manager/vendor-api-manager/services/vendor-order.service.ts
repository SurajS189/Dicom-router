/**
 * @file  vendor-order.service.ts
 * @description Pulls orders from every configured REST vendor into the router.
 *
 * Watermark handling mirrors `db-manager/services/report-service.ts` — read the last
 * fetch time, clamp it, fetch a window, then advance. The watermark is PERSISTED
 * (SQLite), unlike the RADIO poller's in-memory cursor which re-scans from scratch on
 * every restart.
 */

import { inspect } from 'util';
import { ENVIRONMENT } from '../../configuration-manager';
import { WorklistsIntervalRepository, WorklistRepository } from '../../db-manager/repository';
import { VendorApiSource } from '../../models-manager/configuration-service.model';
import { CONSTANT, loggerService } from '../../utilities';
import { fetchWorkList } from '../vendor-api-client';
import { getVendor } from '../vendors';
import VendorOrderQueue, { VendorQueueItem } from '../workers/vendor-order-queue';

/** Vendors speak naive local time ("2026-07-24 14:51:39"), never ISO/UTC. */
function toVendorDateTime(date: Date): string {
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

/** Every VENDOR_API source currently configured. */
export function getVendorApiSources(): VendorApiSource[] {
    const sources = ENVIRONMENT.CONFIGURATION_SERVICE?.SOURCES ?? [];
    return sources.filter((s): s is VendorApiSource => s.TYPE === 'VENDOR_API');
}

function intervalNameFor(source: VendorApiSource): string {
    return `${CONSTANT.VENDOR_API.INTERVAL_PREFIX}-${source.VENDOR.toLowerCase()}`;
}

/** Resolve the fetch window, clamped so a bad stored value can't cause a huge scan. */
async function resolveWindow(source: VendorApiSource): Promise<{ from: Date; to: Date }> {
    const now = new Date();
    const lookbackHours = source.FETCH_DEFAULT_LOOKBACK_HOURS ?? CONSTANT.VENDOR_API.FETCH_DEFAULT_LOOKBACK_HOURS;
    const maxLookbackDays = source.FETCH_MAX_LOOKBACK_DAYS ?? CONSTANT.VENDOR_API.FETCH_MAX_LOOKBACK_DAYS;
    const slackMinutes = source.WINDOW_SLACK_MINUTES ?? CONSTANT.VENDOR_API.WINDOW_SLACK_MINUTES;

    const defaultFrom = new Date(now.getTime() - lookbackHours * 60 * 60 * 1000);
    const maxLookback = new Date(now.getTime() - maxLookbackDays * 24 * 60 * 60 * 1000);

    const intervalName = intervalNameFor(source);
    const row = await WorklistsIntervalRepository.getByIntervalName(intervalName);

    let from = defaultFrom;
    if (!row) {
        await WorklistsIntervalRepository.insertOrUpdateInterval(intervalName, defaultFrom.toISOString());
        loggerService.info(`VENDOR-API [${source.VENDOR}]: no watermark yet, starting at ${defaultFrom.toISOString()}`);
    } else {
        const stored = new Date(row.last_fetched_at);
        if (Number.isNaN(stored.getTime())) {
            loggerService.warn(`VENDOR-API [${source.VENDOR}]: invalid watermark '${row.last_fetched_at}', using ${defaultFrom.toISOString()}`);
        } else {
            // Re-scan a little behind the watermark so rows written late (or edited)
            // are not missed. Overlap is free because we dedup on external_id.
            const withSlack = new Date(stored.getTime() - slackMinutes * 60 * 1000);
            from = withSlack < maxLookback ? maxLookback : withSlack > now ? now : withSlack;
        }
    }

    // Trail 'now' slightly so a row written during this very second isn't missed.
    return { from, to: new Date(now.getTime() - 60 * 1000) };
}

/** One poll of one vendor. */
export async function pollVendor(source: VendorApiSource): Promise<void> {
    const vendor = getVendor(source.VENDOR);
    if (!vendor) {
        loggerService.error(`VENDOR-API: source '${source.UNIQUE_SOURCE_ID}' names unknown vendor '${source.VENDOR}'`);
        return;
    }

    const modalities = source.MODALITIES?.length ? source.MODALITIES : [''];
    const { from, to } = await resolveWindow(source);
    const fromText = toVendorDateTime(from);
    const toText = toVendorDateTime(to);

    let allSucceeded = true;
    let enqueued = 0;
    let skipped = 0;

    for (const modalityName of modalities) {
        try {
            const rows = await fetchWorkList(source, modalityName, fromText, toText);
            // A mistyped modality returns "Found" with zero rows and no error, so the
            // per-modality count is the only signal that the config is wrong.
            loggerService.info(`VENDOR-API [${source.VENDOR}]: ${modalityName || 'all'} -> ${rows.length} row(s) for ${fromText}..${toText}`);

            for (const row of rows) {
                const studyKey = vendor.studyKey(row);
                if (!studyKey) {
                    loggerService.warn(`VENDOR-API [${source.VENDOR}]: row without a study key — skipping`);
                    continue;
                }
                if (await WorklistRepository.getByExternalId(studyKey)) {
                    skipped++;
                    continue;
                }
                const item: VendorQueueItem = { vendor: source.VENDOR, source: source.UNIQUE_SOURCE_ID, modalityName, row };
                await VendorOrderQueue.enqueue(JSON.stringify(item));
                enqueued++;
            }
        } catch (error) {
            allSucceeded = false;
            loggerService.error(`VENDOR-API [${source.VENDOR}]: modality '${modalityName}' failed: ${inspect(error)}`);
        }
    }

    // Only advance the watermark when every modality succeeded — otherwise the failed
    // modality's window would be skipped forever. Re-scanning is safe (we dedup).
    if (allSucceeded) {
        await WorklistsIntervalRepository.updateLastFetchedAt(intervalNameFor(source), to.toISOString());
    }
    loggerService.info(`VENDOR-API [${source.VENDOR}]: enqueued ${enqueued}, skipped ${skipped} already-ingested; watermark ${allSucceeded ? 'advanced' : 'HELD (a modality failed)'}`);
}

/** Poll every configured vendor, sequentially. */
export async function pollAllVendors(): Promise<void> {
    for (const source of getVendorApiSources()) {
        await pollVendor(source);
    }
}
