/**
 * @file  radio-polling.ts
 * @description Interval poller for the legacy RIS SQL Server.
 *
 * Mirrors vendor-poll.worker.ts: an explicit start/stop pair rather than a module-scope
 * setInterval, a re-entrancy guard, and a watermark persisted in local SQLite.
 */

import { inspect } from 'util';
import { queryRisStudies, dropPool, POLL_INTERVAL_MS, RisStudyRow } from './radio-client';
import { mapRisRow, parseRegNo, risStudyKey } from './radio-mapper.util';
import { WorklistService } from '../db-manager/services';
import { RouterIdentityClient } from '../api-manager';
import { WorklistRepository, WorklistsIntervalRepository } from '../db-manager/repository';
import { ENVIRONMENT } from '../configuration-manager';
import { CONSTANT, loggerService } from '../utilities';

/** `null` until the first poll loads it from SQLite. */
let lastSeen: string | null = null;
let isPolling = false;
let timer: ReturnType<typeof setInterval> | undefined;

/**
 * A row is usable only if it identifies a STUDY.
 *
 * `DeptNo` (Type_of_Invest) is required because it is half the study key — the query
 * LEFT JOINs tblPt_Invest, so a visit with no investigation yields a row with a null
 * DeptNo that would otherwise become the phantom study `<VisitId>-null`.
 *
 * `ProcedureName` is deliberately NOT required: it comes from a LEFT JOIN on Dept, and a
 * Type_of_Invest with no Dept row is a referential gap in legacy data, not a reason to
 * discard a real study. It degrades to modality 'DX' and an empty description.
 * `Mobile` is not required either — it is placeholder '0' throughout this RIS and the
 * mapper discards anything that isn't 10 digits regardless.
 */
function hasMandatory(row: RisStudyRow): boolean {
    return !!(row.VisitId && row.DeptNo !== null && row.DeptNo !== undefined && row.PatientName && row.StudyDate);
}

/**
 * Wind a Pt_RegNo (`yyyyMMddHHmmss`) back by `minutes`.
 *
 * Pt_RegNo is monotonic, so `> watermark` alone can never return a study added to a visit
 * we have already passed. Re-querying a slack window behind the watermark catches those.
 * Returns the input unchanged if it is not a 14-digit registration number.
 */
export function rewindRegNo(regNo: string, minutes: number): string {
    const at = parseRegNo(regNo);
    if (!at || minutes <= 0) return regNo;
    at.setMinutes(at.getMinutes() - minutes);

    return toRegNo(at);
}

/** Format a local-time Date as a Pt_RegNo (`yyyyMMddHHmmss`). */
export function toRegNo(at: Date): string {
    const pad = (n: number): string => String(n).padStart(2, '0');
    return `${at.getFullYear()}${pad(at.getMonth() + 1)}${pad(at.getDate())}${pad(at.getHours())}${pad(at.getMinutes())}${pad(at.getSeconds())}`;
}

async function loadWatermark(): Promise<string> {
    const row = await WorklistsIntervalRepository.getByIntervalName(CONSTANT.RADIO.INTERVAL_NAME);
    if (row?.last_fetched_at) return row.last_fetched_at;

    // FIRST RUN ONLY. Seeding at '0' would ingest the entire RIS history, which on a live
    // install is six figures of studies pushed one backend call at a time — so a fresh
    // router starts DEFAULT_LOOKBACK_HOURS back, and RADIO_START_FROM lets a site pick an
    // exact Pt_RegNo instead. Once a watermark is stored this is never consulted again,
    // so changing it later cannot rewind an existing install.
    const seed = ENVIRONMENT.RADIO_START_FROM;
    if (seed && /^\d{14}$/.test(seed)) {
        loggerService.info(`RADIO: no stored watermark, seeding from RADIO_START_FROM=${seed}`);
        return seed;
    }
    if (seed) loggerService.warn(`RADIO: ignoring RADIO_START_FROM='${seed}' — expected 14 digits (yyyyMMddHHmmss)`);

    const fallback = rewindRegNo(toRegNo(new Date()), CONSTANT.RADIO.DEFAULT_LOOKBACK_HOURS * 60);
    loggerService.info(`RADIO: no stored watermark, seeding ${CONSTANT.RADIO.DEFAULT_LOOKBACK_HOURS}h back from ${fallback}`);
    return fallback;
}

async function saveWatermark(value: string): Promise<void> {
    await WorklistsIntervalRepository.insertOrUpdateInterval(CONSTANT.RADIO.INTERVAL_NAME, value);
}

async function pollOnce(): Promise<void> {
    // Skip rather than overlap: a slow RIS must not stack up polls.
    if (isPolling) {
        loggerService.info('RADIO: previous poll still running, skipping this tick');
        return;
    }
    isPolling = true;

    try {
        if (lastSeen === null) {
            lastSeen = await loadWatermark();
            loggerService.info(`RADIO: resuming from watermark ${lastSeen}`);
        }

        const slack = ENVIRONMENT.RADIO_WINDOW_SLACK_MINUTES ?? CONSTANT.RADIO.WINDOW_SLACK_MINUTES;
        const rows = await queryRisStudies(rewindRegNo(lastSeen, slack));
        if (rows.length === 0) return;

        // ⚠️ The watermark may only advance past a visit once EVERY study in it is done.
        // One row is one study and a visit's rows share one Pt_RegNo, so committing a
        // row's VisitId mid-visit and then aborting would move the watermark past the
        // siblings that never got pushed — `WHERE Pt_RegNo > @lastSeen` excludes the whole
        // visit next time and those studies are lost for good.
        let committed = lastSeen;
        let visitId: string | null = null;
        let visitComplete = true;
        let aborted = false;
        let pushed = 0;
        let skipped = 0;
        let known = 0;

        for (const row of rows) {
            if (row.VisitId !== visitId) {
                if (visitId !== null && visitComplete) committed = visitId;
                visitId = row.VisitId;
                visitComplete = true;
            }

            // A skipped row is "done" — it must not hold its visit's watermark back forever.
            if (!hasMandatory(row)) {
                loggerService.warn(`RADIO: skipping row missing mandatory field(s); visit=${row.VisitId} dept=${row.DeptNo}`);
                skipped++;
                continue;
            }

            // createAndStoreServiceRequest ALWAYS calls the backend — it has no local
            // short-circuit for a study it already ingested. Without this check the
            // re-scan window would re-POST every study of the last WINDOW_SLACK_MINUTES
            // on every tick. One indexed SQLite lookup keeps the window essentially free.
            if (await WorklistRepository.getByExternalId(risStudyKey(row))) {
                known++;
                continue;
            }

            try {
                const siteName = await RouterIdentityClient.getSiteName();
                await WorklistService.createAndStoreServiceRequest(mapRisRow(row, siteName));
                pushed++;
            } catch (err) {
                const detail = (err as { response?: { data?: unknown } })?.response?.data ?? err;
                loggerService.error(`RADIO: push failed at visit=${row.VisitId} dept=${row.DeptNo}; whole visit retries next poll: ${inspect(detail, { depth: 6 })}`);
                visitComplete = false;
                aborted = true;
                break;
            }
        }

        // The final visit only counts when the loop ran to completion.
        if (!aborted && visitId !== null && visitComplete) committed = visitId;

        if (committed !== lastSeen) {
            lastSeen = committed;
            await saveWatermark(lastSeen);
        }
        if (pushed || skipped) {
            loggerService.info(`RADIO: pushed ${pushed}, skipped ${skipped}, already known ${known} of ${rows.length} row(s); watermark=${lastSeen}`);
        }
    } catch (err) {
        // Watermark is deliberately NOT advanced here, so the window is re-scanned.
        dropPool();
        loggerService.error(`RADIO poll failed: ${inspect(err)}`);
    } finally {
        isPolling = false;
    }
}

/** Start polling the RIS. The caller is responsible for checking that RADIO is configured. */
export function startRadioPolling(): void {
    // Report-out routes by `worklist.source`, which the mapper hardcodes to 'RADIO', and
    // findSourceAndDestinationsById() matches that against UNIQUE_SOURCE_ID. A source named
    // anything else ingests fine but silently never delivers a report, so say so at boot.
    const misnamed = ENVIRONMENT.CONFIGURATION_SERVICE?.SOURCES?.some((src) => src.TYPE === CONSTANT.RADIO.SOURCE && src.UNIQUE_SOURCE_ID !== CONSTANT.RADIO.SOURCE);
    if (misnamed) {
        loggerService.warn(`RADIO: source UNIQUE_SOURCE_ID must be exactly '${CONSTANT.RADIO.SOURCE}' or report write-back will never route to its destinations`);
    }

    loggerService.info(`RADIO: starting poller every ${POLL_INTERVAL_MS}ms`);
    void pollOnce(); // poll immediately rather than waiting a full interval
    timer = setInterval(() => void pollOnce(), POLL_INTERVAL_MS);
}

export function stopRadioPolling(): void {
    if (timer) clearInterval(timer);
    timer = undefined;
}
