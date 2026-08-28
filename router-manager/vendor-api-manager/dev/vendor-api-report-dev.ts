/**
 * @file  vendor-api-report-dev.ts
 * @description Standalone harness for the VENDOR_API report-out flow.
 *
 * Usage:
 *   # normal: fetch reports in a window and let the queue route them
 *   npx tsx router-manager/vendor-api-manager/dev/vendor-api-report-dev.ts
 *
 *   # replay ONE known report (bypasses the backend's 15-day from-date cap)
 *   npx tsx .../vendor-api-report-dev.ts --replay <worklistId> <versionId> [modality] [source]
 *
 *   # e.g. to dry-run a report through the LABMAT destination instead of ITDOSE
 *   # (worklistId/versionId just need to be a real, already-downloadable report —
 *   # its original vendor doesn't matter, this only exercises delivery mechanics):
 *   npx tsx .../vendor-api-report-dev.ts --replay <worklistId> <versionId> MR LABMAT
 */
// MUST be first: loading api-manager ahead of the utilities barrel breaks the
// utilities <-> api-manager import cycle that otherwise crashes at startup.
import { ReportClient } from '../../api-manager';
import { inspect } from 'util';
import { initDb } from '../../db-manager/knex';
import { reportProcessingQueue } from '../../reports-manager/queues/retrieve-reports.queue';
import { reportDeliveryQueue } from '../../reports-manager/queues/report-delivery.queue';
import { ReportResponseItem } from '../../models-manager/report-payload.modal';
import { ENVIRONMENT } from '../../configuration-manager';
import { loggerService } from '../../utilities';

process.on('unhandledRejection', (e) => loggerService.error(`unhandledRejection: ${inspect(e)}`));
process.on('uncaughtException', (e) => loggerService.error(`uncaughtException: ${inspect(e)}`));

const DRAIN_WAIT_MS = 60_000;

async function main() {
    await initDb();
    await reportProcessingQueue.initialize();
    await reportDeliveryQueue.initialize();

    if (process.argv[2] === '--replay') {
        const worklistId = process.argv[3];
        const versionId = process.argv[4];
        if (!worklistId || !versionId) {
            console.error('usage: --replay <worklistId> <versionId> [modality]');
            process.exit(1);
        }
        const source = process.argv[6] ?? 'ITDOSE';
        const payload: ReportResponseItem = {
            id: worklistId, // = router-local tb_worklist.innovxcare_id, used to recover the vendor key
            source,
            modality: process.argv[5] ?? 'MR',
            reports: [{ versions: [{ id: versionId, versionNumber: 1 }] }],
        };
        loggerService.info(`[vendor-api-report-dev] REPLAY worklistId=${worklistId} versionId=${versionId} source=${source}`);
        await reportProcessingQueue.enqueue(payload, 0);
    } else {
        const now = new Date();
        const from = process.argv[2] ? new Date(`${process.argv[2]}T00:00:00.000Z`) : new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);
        loggerService.info(`[vendor-api-report-dev] fetching reports ${from.toISOString()} .. ${now.toISOString()}`);
        const response = await ReportClient.getReports(from.toISOString(), now.toISOString());
        const reports = Array.isArray(response) ? response : [];
        loggerService.info(`[vendor-api-report-dev] got ${reports.length} report(s)`);
        for (const report of reports) {
            if (typeof report.source !== 'string' || report.source.trim() === '') report.source = ENVIRONMENT.REPORT_DEFAULT_SOURCE;
            await reportProcessingQueue.enqueue(report, 0);
        }
    }

    loggerService.info(`[vendor-api-report-dev] waiting ${DRAIN_WAIT_MS / 1000}s for the queue to drain...`);
    await new Promise((r) => setTimeout(r, DRAIN_WAIT_MS));
    loggerService.info('[vendor-api-report-dev] done');
    process.exit(0);
}

main().catch((e) => {
    loggerService.error(inspect(e));
    process.exit(1);
});
