/**
 * @file  vendor-order-queue.ts
 * @description Durable queue for orders pulled from a REST vendor.
 *
 * Each item is ONE study row plus the context needed to map it, so a crash mid-batch
 * replays only the rows that never landed.
 */

import { inspect } from 'util';
import { PersistentQueue } from '../../db-manager/utilities';
import { WorklistService } from '../../db-manager/services';
import { WorklistRepository } from '../../db-manager/repository';
import { VendorApiRow } from '../../models-manager/vendor-api.model';
import { CONSTANT, loggerService } from '../../utilities';
import { unwrapResponseBody } from '../../api-manager/unwrap-response';
import { getVendor } from '../vendors';
import { RouterIdentityClient } from '../../api-manager';

export type VendorQueueItem = {
    vendor: string;
    source: string;
    /** Fallback only — the row itself carries the modality since the fetch is combined. */
    modalityName?: string;
    row: VendorApiRow;
};

class VendorOrderQueue extends PersistentQueue<string> {
    constructor() {
        super(CONSTANT.VENDOR_API.QUEUE_NAME);
    }

    async handle(rawItem: string) {
        try {
            const item: VendorQueueItem = JSON.parse(rawItem);
            const vendor = getVendor(item.vendor);
            if (!vendor) {
                loggerService.error(`VENDOR-API: no vendor registered for '${item.vendor}' — dropping row`);
                return;
            }

            const studyKey = vendor.studyKey(item.row);
            if (!studyKey) {
                loggerService.warn(`VENDOR-API [${item.vendor}]: row has no study key — skipping`);
                return;
            }

            // Re-check here as well as in the poller: a queue replay after restart can
            // resurrect rows that were already ingested, and tb_worklist.external_id
            // carries a UNIQUE index, so a blind insert would throw.
            const existing = await WorklistRepository.getByExternalId(studyKey);
            if (existing) {
                loggerService.info(`VENDOR-API [${item.vendor}]: ${studyKey} already ingested — skipping`);
                return;
            }

            // IT Dose does not currently provide Institution Name. Preserve it if a row
            // ever includes the field, otherwise use the router's configured site name.
            const rowInstitutionName = item.row.InstitutionName;
            const hasInstitutionName = typeof rowInstitutionName === 'string' && rowInstitutionName.trim().length > 0;
            const siteName = vendor.key.toUpperCase() === 'ITDOSE' && !hasInstitutionName
                ? await RouterIdentityClient.getSiteName()
                : undefined;
            const request = vendor.mapRow(item.row, {
                source: item.source,
                modalityName: item.modalityName,
                siteName,
            });
            if (!request) {
                loggerService.warn(`VENDOR-API [${item.vendor}]: row ${studyKey} could not be mapped — skipping`);
                return;
            }

            // STEP 6 — pushes to Spark first, then mirrors into local SQLite.
            const result = await WorklistService.createAndStoreServiceRequest(request);
            const created = unwrapResponseBody(result) ?? {};
            loggerService.info(`VENDOR-API [6/6] CREATED  ${studyKey} -> spark patient=${created?.patient?.id ?? 'reused'} visit=${created?.visit?.id ?? 'reused'} worklist=${created?.study?.id ?? '?'}`);
        } catch (error) {
            loggerService.error(`VENDOR-API: failed to process order: ${inspect(error)}`);
            throw error; // let PersistentQueue count the retry and replay the row
        }
    }
}

export default new VendorOrderQueue();
