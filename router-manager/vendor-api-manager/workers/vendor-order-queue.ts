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
import { getVendor } from '../vendors';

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

            const request = vendor.mapRow(item.row, { source: item.source, modalityName: item.modalityName });
            if (!request) {
                loggerService.warn(`VENDOR-API [${item.vendor}]: row ${studyKey} could not be mapped — skipping`);
                return;
            }

            // STEP 5 — what the vendor row became. Check name/age/sex parsing here:
            // the vendor packs all three into PatientName, so this is where a bad
            // parse would show up before it reaches Spark.
            const p = request.patient ?? {};
            const w = request.worklist ?? {};
            loggerService.info(`VENDOR-API [5/6] MAPPED   ${studyKey}`);
            loggerService.info(`VENDOR-API [5/6]   patient : id=${p.id} name="${p.name}" sex=${p.gender} age=${p.age} dob=${p.dob ?? '-'} phone=${p.phone ?? '-'}`);
            loggerService.info(`VENDOR-API [5/6]   visit   : id=${request.visit?.id}`);
            loggerService.info(`VENDOR-API [5/6]   study   : modality=${w.modality} acc=${w.ascensionNumber} desc="${w.studyDescription}" date=${w.studyDate instanceof Date ? w.studyDate.toISOString() : w.studyDate}`);
            loggerService.info(`VENDOR-API [5/6]   uuid    : ${w.studyUUID}`);

            // STEP 6 — pushes to Spark first, then mirrors into local SQLite.
            const result = await WorklistService.createAndStoreServiceRequest(request);
            const created = result?.data ?? {};
            loggerService.info(`VENDOR-API [6/6] CREATED  ${studyKey} -> spark patient=${created?.patient?.id ?? 'reused'} visit=${created?.visit?.id ?? 'reused'} worklist=${created?.study?.id ?? '?'}`);
        } catch (error) {
            loggerService.error(`VENDOR-API: failed to process order: ${inspect(error)}`);
            throw error; // let PersistentQueue count the retry and replay the row
        }
    }
}

export default new VendorOrderQueue();
