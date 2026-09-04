/**
 * @file  radio-report-dev.ts
 * @description Standalone harness for the RADIO **report-out** flow (no HL7/FHIR/Orthanc).
 *
 * Exercises the real delivery path:
 *   ReportClient.getReports(from,to) → reportProcessingQueue.enqueue()
 *   → ReportProcessingQueue.handle() → processRISFileReport()
 *      → S3 fetch → atomicWrite(<Pt_RegNo>-i-<Type_of_Invest>.pdf) → markReportGenerated()
 *
 * WHY IT CALLS ReportClient DIRECTLY INSTEAD OF ReportService.fetchReports():
 * `fetchReports` clamps its from-date to CONSTANT.REPORTS.REPORTS_FETCH_MAX_LOOKBACK_DAYS
 * (10 days). That clamp is correct for production but makes older reports untestable.
 * This harness skips ONLY the watermark/clamp logic; everything downstream — queue,
 * handler, processor, S3, file write, RIS flag — is the identical production code path.
 *
 * NOTE — the BACKEND also caps this: `queryReportSchema` requires
 * `from > now - 15 days` (validator.js:103), so reports older than 15 days cannot be
 * fetched through the API at all. For those, use replay mode below.
 *
 * Usage:
 *   npx tsx router-manager/radio/dev/radio-report-dev.ts 2026-08-10 2026-08-21
 *   npx tsx router-manager/radio/dev/radio-report-dev.ts            # default: last 14 days
 *
 *   # replay ONE known report straight into the queue (bypasses the 15-day API cap):
 *   npx tsx router-manager/radio/dev/radio-report-dev.ts --replay <worklistId> <versionId> [modality]
 */
// FIRST import: forces CONSTANT/utilities to initialize before orthanc-client (see the
// module-load cycle note in utilities/index.ts).
import { ReportClient } from '../../api-manager';
import { inspect } from 'util';
import { initDb } from '../../db-manager/knex';
import { reportProcessingQueue } from '../../reports-manager/queues/retrieve-reports.queue';
import { ENVIRONMENT } from '../../configuration-manager';
import { ReportResponseItem } from '../../models-manager/report-payload.modal';
import { loggerService } from '../../utilities';

process.on('unhandledRejection', (e) => loggerService.error(`unhandledRejection: ${inspect(e)}`));
process.on('uncaughtException', (e) => loggerService.error(`uncaughtException: ${inspect(e)}`));

const DRAIN_WAIT_MS = 90_000;

async function main() {
    const now = new Date();

    // ---- replay mode: push one known report straight into the queue ----
    if (process.argv[2] === '--replay') {
        const worklistId = process.argv[3];
        const versionId = process.argv[4];
        const modality = process.argv[5] ?? 'CT';
        if (!worklistId || !versionId) {
            loggerService.error('[radio-report-dev] usage: --replay <worklistId> <versionId> [modality]');
            process.exit(1);
        }

        await initDb();
        await reportProcessingQueue.initialize();

        const payload: ReportResponseItem = {
            id: worklistId, // = router-local tb_worklist.innovxcare_id, used to recover the RIS keys
            source: 'RADIO',
            modality,
            reports: [{ versions: [{ id: versionId, versionNumber: 1 }] }],
        };
        loggerService.info(`[radio-report-dev] REPLAY worklistId=${worklistId} versionId=${versionId}`);
        await reportProcessingQueue.enqueue(payload, 0);

        loggerService.info(`[radio-report-dev] waiting ${DRAIN_WAIT_MS / 1000}s for queue to drain...`);
        await new Promise((r) => setTimeout(r, DRAIN_WAIT_MS));
        loggerService.info('[radio-report-dev] done');
        process.exit(0);
    }

    // ---- normal mode: fetch a date range through the real client ----
    const from = process.argv[2] ? new Date(`${process.argv[2]}T00:00:00.000Z`).toISOString() : new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000).toISOString();
    const to = process.argv[3] ? new Date(`${process.argv[3]}T00:00:00.000Z`).toISOString() : now.toISOString();

    await initDb();
    await reportProcessingQueue.initialize();

    loggerService.info(`[radio-report-dev] fetching reports ${from} .. ${to}`);
    const response = await ReportClient.getReports(from, to);
    const reports = Array.isArray(response) ? response : [];
    loggerService.info(`[radio-report-dev] got ${reports.length} report(s)`);

    let radioCount = 0;
    for (const report of reports) {
        if (typeof report.source !== 'string' || report.source.trim() === '') {
            report.source = ENVIRONMENT.REPORT_DEFAULT_SOURCE;
        }
        loggerService.info(`[radio-report-dev] report id=${report.id} source=${report.source} modality=${report.modality ?? '?'}`);
        if (report.source === 'RADIO') radioCount++;

        const priority = (report.modality?.toUpperCase() ?? '').includes('US') ? 2 : 0;
        await reportProcessingQueue.enqueue(report, priority);
    }
    loggerService.info(`[radio-report-dev] enqueued ${reports.length} (${radioCount} with source=RADIO)`);

    // enqueue() returns immediately; the queue drains asynchronously. Hold the process open.
    loggerService.info(`[radio-report-dev] waiting ${DRAIN_WAIT_MS / 1000}s for queue to drain...`);
    await new Promise((r) => setTimeout(r, DRAIN_WAIT_MS));
    loggerService.info('[radio-report-dev] done');
    process.exit(0);
}

main().catch((e) => {
    loggerService.error(inspect(e));
    process.exit(1);
});
