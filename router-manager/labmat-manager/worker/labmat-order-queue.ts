/**
 * @file  labmat-order-queue.ts
 * @description Persistent queue for Labmat orders. Reuses the shared PersistentQueue
 *              (SQLite-backed, crash-recoverable, CONCURRENCY=1). Each queue item is
 *              one whole order; handle() fans it out into one service-request per study
 *              and processes them sequentially (Option B).
 *
 */

import { PersistentQueue } from '../../db-manager/utilities';
import { WorklistService } from '../../db-manager/services';
import { CONSTANT, loggerService } from '../../utilities';
import { LabmatOrder } from '../../models-manager';
import { mapLabmatOrderToServiceRequests } from '../mapper/labmat-to-model.util';
import { RouterIdentityClient } from '../../api-manager';
import { inspect } from 'util';

class LabmatOrderQueue extends PersistentQueue<string> {
    constructor() {
        super('Labmat-Order-Queue');
    }

    /**
     * Invoked by the queue executor when an order is ready to process.
     * The raw message is the JSON string of a (already validated) LabmatOrder.
     */
    async handle(rawOrder: string) {
        try {
            const order: LabmatOrder = JSON.parse(rawOrder);
            // Preserve Labmat's per-study institution name; look up the configured
            // site only when at least one study needs the agreed fallback.
            const needsInstitutionFallback = order.studies.some((study) => !study.institutionName?.trim());
            const siteName = needsInstitutionFallback
                ? await RouterIdentityClient.getSiteName()
                : undefined;
            const requests = mapLabmatOrderToServiceRequests(order, CONSTANT.LABMAT.SOURCE, siteName);

            loggerService.info(
                `Labmat Queue: processing visitId=${order?.visit?.visitId} with ${requests.length} study(ies).`,
            );

            // Sequential — study #1 creates patient+visit (+study), study #2 reuses them.
            // Kept explicit here so correctness never depends on the queue concurrency setting.
            for (const request of requests) {
                await WorklistService.createAndStoreServiceRequest(request);
            }

            loggerService.info(`Labmat Queue: completed visitId=${order?.visit?.visitId}.`);
        } catch (error) {
            // Re-throw so PersistentQueue increments retry_count and retries with backoff.
            loggerService.error(`Labmat Queue: handle() failed: ${inspect(error)}`);
            throw error;
        }
    }
}

export default new LabmatOrderQueue();
