/**
 * @file  report-delivery.queue.ts
 * @description Durable outbox for report-delivery audit records.
 *
 * WHY A SEPARATE QUEUE INSTEAD OF POSTING INLINE:
 * Delivering a report to an external system is IRREVERSIBLE — the vendor now has the
 * PDF. If the audit write were inline and the backend were unreachable, we would have
 * to choose between throwing (which makes the report queue retry and RE-UPLOAD the
 * report, duplicating it at the vendor) and swallowing the error (a real delivery with
 * no audit record — exactly what audit must never do).
 *
 * Enqueuing instead makes the record durable locally the instant the upload returns,
 * and this queue retries the backend on its own. An audit failure can therefore never
 * trigger a second upload.
 */

import { inspect } from 'util';
import { PersistentQueue } from '../../db-manager/utilities';
import { WorklistClient } from '../../api-manager';
import { ReportDeliveryModel } from '../../models-manager/report-delivery.model';
import { CONSTANT, loggerService } from '../../utilities';

export class ReportDeliveryQueue extends PersistentQueue<ReportDeliveryModel> {
    constructor() {
        super(CONSTANT.REPORT_DELIVERY.QUEUE_NAME);
    }

    async handle(payload: ReportDeliveryModel) {
        try {
            await WorklistClient.recordReportDelivery(payload);
            loggerService.info(`REPORT-DELIVERY: recorded ${payload.status} for ${payload.externalId ?? payload.worklistId} -> ${payload.destinationId}`);
        } catch (error) {
            loggerService.error(`REPORT-DELIVERY: failed to record audit row for ${payload.worklistId}: ${inspect(error)}`);
            throw error; // re-throw so PersistentQueue counts the retry and replays it
        }
    }
}

export const reportDeliveryQueue = new ReportDeliveryQueue();

/**
 * Queue one delivery attempt for recording. Never throws — an audit problem must not
 * break, or retry, the delivery itself.
 */
export async function recordDeliveryAttempt(delivery: ReportDeliveryModel): Promise<void> {
    try {
        await reportDeliveryQueue.enqueue(delivery);
    } catch (error) {
        loggerService.error(`REPORT-DELIVERY: could not enqueue audit row for ${delivery.worklistId}: ${inspect(error)}`);
    }
}
