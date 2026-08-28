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

/**
 * Same format, but forced to 00:00:00.
 *
 * ⚠️ THE VENDOR FILTERS ON A DATE-ONLY COLUMN, NOT THE STUDY TIMESTAMP.
 * Verified against the live API: a FromDate of `00:00:00` returns the day's rows,
 * while `00:00:01` returns NONE — because the study's date, normalised to midnight,
 * is compared against the full FromDate we send. Any time-of-day in FromDate
 * therefore excludes that entire day.
 *
 * This fails silently: the response is `status:true, "No Record Found"`, which is
 * indistinguishable from a genuinely quiet window. Left uncorrected, only the first
 * poll after midnight ever returns anything.
 *
 * So the window is widened to whole days. Re-fetching a day repeatedly is harmless —
 * `getByExternalId` skips everything already ingested.
 */
function toVendorDayStart(date: Date): string {
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} 00:00:00`;
}


export function buildModalityFilter(modalities: string[]): string {
    return modalities
        .map((m) => m.trim().replace(/'/g, ''))
        .filter(Boolean)
        .map((m) => `'${m}'`)
        .join(',');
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

    // The vendor rejects a blank modalityName outright, so an unconfigured source is a
    // config error, not an "all modalities" shorthand.
    const modalityFilter = buildModalityFilter(source.MODALITIES ?? []);
    if (!modalityFilter) {
        loggerService.error(`VENDOR-API [${source.VENDOR}]: MODALITIES is empty — the vendor rejects a blank modalityName ("cannot be blank"). Nothing will be fetched.`);
        return;
    }

    const { from, to } = await resolveWindow(source);
    // FromDate MUST be midnight — see toVendorDayStart. ToDate keeps its time only
    // for readability; the vendor ignores it.
    const fromText = toVendorDayStart(from);
    const toText = toVendorDateTime(to);

    let succeeded = true;
    let enqueued = 0;
    let skipped = 0;

    // ONE call for every modality — see buildModalityFilter.
    try {
        const rows = await fetchWorkList(source, modalityFilter, fromText, toText);

        // A modality that stops returning rows produces no error, so this breakdown is
        // the only signal that a configured modality has gone quiet or been renamed.
        const byModality = new Map<string, number>();
        for (const row of rows) {
            const label = vendor.rowModality?.(row) ?? '(unknown)';
            byModality.set(label, (byModality.get(label) ?? 0) + 1);
        }
        const breakdown = source.MODALITIES?.map((m) => `${m}=${byModality.get(m) ?? 0}`).join(' ') ?? '';
        const unexpected = [...byModality.keys()].filter((k) => !source.MODALITIES?.includes(k));
        loggerService.info(`VENDOR-API [${source.VENDOR}]: ${rows.length} row(s) for ${fromText}..${toText} — ${breakdown}${unexpected.length ? ` | not in config: ${unexpected.join(',')}` : ''}`);

        for (const row of rows) {
            const studyKey = vendor.studyKey(row);
            if (!studyKey) {
                loggerService.warn(`VENDOR-API [${source.VENDOR}]: row without a study key — skipping`);
                continue;
            }
            // STEP 3 — duplicate check against what this router already ingested.
            if (await WorklistRepository.getByExternalId(studyKey)) {
                loggerService.info(`VENDOR-API [3/6] SKIP     ${studyKey} — already in local tb_worklist`);
                skipped++;
                continue;
            }
            // STEP 4 — hand it to the durable queue; nothing has reached Spark yet.
            // The row carries its own modality now that one call covers them all.
            const modalityName = vendor.rowModality?.(row);
            const item: VendorQueueItem = { vendor: source.VENDOR, source: source.UNIQUE_SOURCE_ID, modalityName, row };
            await VendorOrderQueue.enqueue(JSON.stringify(item));
            loggerService.info(`VENDOR-API [4/6] QUEUED   ${studyKey} (${modalityName ?? '?'})`);
            enqueued++;
        }
    } catch (error) {
        succeeded = false;
        loggerService.error(`VENDOR-API [${source.VENDOR}]: worklist fetch failed: ${inspect(error)}`);
    }

    // Hold the watermark on failure — otherwise this window would be skipped forever.
    // Re-scanning is safe (we dedup on external_id).
    if (succeeded) {
        await WorklistsIntervalRepository.updateLastFetchedAt(intervalNameFor(source), to.toISOString());
    }
    loggerService.info(`VENDOR-API [${source.VENDOR}]: enqueued ${enqueued}, skipped ${skipped} already-ingested; watermark ${succeeded ? 'advanced' : 'HELD (fetch failed)'}`);
}

/** Poll every configured vendor, sequentially. */
export async function pollAllVendors(): Promise<void> {
    for (const source of getVendorApiSources()) {
        await pollVendor(source);
    }
}
