/**
 * @file  [vendor-report-retry.queue.ts]
 * @description Re-delivers a report to a VENDOR_API destination (e.g. ITDose) that
 *              failed on the first pass. The first pass gives up after a few seconds of
 *              retries, so without this an ITDose outage left the report FAILED for good.
 *              Only the failed destination is retried — HL7/FHIR/DICOM targets that
 *              already succeeded are never re-sent.
 */
import { WorklistClient } from '../../api-manager';
import { PersistentQueue } from '../../db-manager/utilities';
import { DELIVERY_ACTION } from '../../models-manager/report-delivery.model';
import { VendorApiDestination } from '../../models-manager/configuration-service.model';
import { ReportResponseItem } from '../../models-manager/report-payload.modal';
import { CONSTANT, loggerService } from '../../utilities';
import { findSourceAndDestinationsById } from '../../utilities/find-source-destination';
import { processVendorApiReport } from '../processors/vendor-api-processor/vendor-api-processing.service';

export type VendorReportRetryItem = {
    report: ReportResponseItem;
    destinationId: string;
    /** Every other target already succeeded, so a successful retry completes the report. */
    othersDelivered: boolean;
    /** ISO time the retry was queued; anything delivered after it is newer than this version. */
    queuedAt: string;
};

class VendorReportRetryQueue extends PersistentQueue<VendorReportRetryItem> {
    constructor() {
        super('Vendor-Report-Retry-Queue', { maxAttempts: CONSTANT.QUEUE.LONG_RETRY.MAX_ATTEMPTS, maxBackoffMs: CONSTANT.QUEUE.LONG_RETRY.MAX_BACKOFF_MS });
    }

    async handle({ report, destinationId, othersDelivered, queuedAt }: VendorReportRetryItem) {
        // Re-read config each attempt: a destination removed since the failure is dropped.
        const result = findSourceAndDestinationsById(report?.source ?? '');
        const destination = result?.destinations.find((d): d is VendorApiDestination => d.TYPE === 'VENDOR_API' && d.DEST_ID === destinationId);
        if (!result || !destination) {
            loggerService.warn(`VENDOR-API retry: destination ${destinationId} for report ${report?.id} is no longer configured — dropping`);
            return;
        }

        // If a later fetch already delivered a newer version here, sending this one now
        // would overwrite the vendor's copy with an older report.
        const deliveries = await WorklistClient.getReportDeliveries(report?.id ?? '');
        const newerDelivered = deliveries.some((d) => d.action === DELIVERY_ACTION.DELIVERED && d.destinationId === destinationId && (d.createdAt ?? '') > queuedAt);
        if (newerDelivered) {
            loggerService.info(`VENDOR-API retry: a newer delivery to ${destinationId} exists for report ${report?.id} — dropping this retry`);
            return;
        }

        // Fetches a fresh PDF link each time and skips versions already delivered.
        const delivery = await processVendorApiReport(report, result.source, [destination]);
        if (!delivery?.sentTo.includes(destinationId)) {
            throw new Error(`report ${report?.id} still not delivered to ${destinationId}`);
        }

        loggerService.info(`VENDOR-API retry: report ${report?.id} delivered to ${destinationId}`);
        if (othersDelivered && report?.id) {
            await WorklistClient.updateWorklistById(report.id, { transferStatus: CONSTANT.REPORTS.TRANSFER_STATUS.TRANSFERED });
        }
    }
}

export const vendorReportRetryQueue = new VendorReportRetryQueue();
