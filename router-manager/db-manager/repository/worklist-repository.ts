/**
 * @file [worklist-repository.ts]
 * @description DB operations on tb_worklist table using Knex
 */

import { runWithRetry } from '../utilities/run-with-retry';
import { WorklistModel, ServiceRequestModel } from '../../models-manager';
import crypto from 'crypto';
import { loggerService, CONSTANT } from '../../utilities';
import knex from '../knex';
import { RepositoryBase } from './repository-base';
import { inspect } from 'util';

class WorklistRepository  extends RepositoryBase {
    constructor() {
        super(knex, 'tb_worklist');
    }
    /**
     * Insert a single worklist record.
     */
    async create(serviceRequest: ServiceRequestModel): Promise<void> {
        loggerService.info('WorklistRepository.create called.');

        const record = {
            id: crypto.randomUUID(),
            study_date: serviceRequest?.worklist?.studyDate,
            modality: serviceRequest?.worklist?.modality,
            anatomy: serviceRequest?.worklist?.anatomy,
            study_description: serviceRequest?.worklist?.studyDescription,
            reporting_doctor: serviceRequest?.worklist?.reportingDoctor,
            institution_name: serviceRequest?.worklist?.institutionName,
            patient_name: serviceRequest?.worklist?.patientName,
            patient_id: serviceRequest?.worklist?.patientID,
            patient_sex: serviceRequest?.worklist?.patientSex,
            patient_age: serviceRequest?.worklist?.patientAge,
            study_number: serviceRequest?.worklist?.studyNumber,
            study_uuid: serviceRequest?.worklist?.studyUUID,
            pacs_sync_status: serviceRequest?.worklist?.pacsSyncStatus,
            router_id: serviceRequest?.worklist?.routerId,
            is_deleted: serviceRequest?.worklist?.isDeleted ? 1 : 0,
            innovxcare_id: serviceRequest?.worklist?.innovxcareId,
            visit_id: serviceRequest?.visit?.id,
            external_id: serviceRequest?.worklist?.id,
            source: serviceRequest?.worklist?.source,
            transfer_status: serviceRequest?.worklist?.transferStatus,
        };

        await this.insert(record);
        loggerService.info(`Worklist inserted: ${record.external_id}`);
    }

    /**
     * Bulk insert worklists
     */
    async bulkInsert(worklists: WorklistModel[]): Promise<void> {
        loggerService.info('WorklistRepository.bulkInsert called.');

        const records = worklists.map((w) => ({
            id: crypto.randomUUID(),
            study_date: w.studyDate,
            modality: w.modality,
            anatomy: w.anatomy,
            study_description: w.studyDescription,
            reporting_doctor: w.reportingDoctor,
            institution_name: w.institutionName,
            patient_name: w.patientName,
            patient_id: w.patientID,
            patient_sex: w.patientSex,
            patient_age: w.patientAge,
            study_number: w.studyNumber,
            study_uuid: w.studyUUID,
            pacs_sync_status: w.pacsSyncStatus,
            router_id: w.routerId,
            is_deleted: w.isDeleted ? 1 : 0,
            innovxcare_id: w.innovxcareId,
            external_id: w.id,
            source: w.source,
            transfer_status: w.transferStatus,
        }));

        // Fetch windows can overlap across restarts and re-deliver rows, so skip
        // rows that are already stored rather than failing the whole chunk. The
        // conflict target is left off deliberately: the unique index on
        // external_id is partial, which SQLite refuses to name in ON CONFLICT.
        await runWithRetry(() =>
            knex.transaction(async(trx) => {
                for (let i = 0; i < records.length; i += CONSTANT.LOCAL_DB.BULK_INSERT_CHUNK_SIZE) {
                    const chunk = records.slice(i, i + CONSTANT.LOCAL_DB.BULK_INSERT_CHUNK_SIZE);
                    await trx('tb_worklist').insert(chunk).onConflict().ignore();
                }
            }),
        );
        loggerService.info(`WorklistRepository.bulkInsert: Bulk insert of ${records.length} worklists completed.`);
    }

    /**
     * Retrieves a worklist by its external ID.
     */
    async getByExternalId(externalId: string): Promise<any | null> {
        loggerService.info('WorklistRepository.getByExternalId called.');
        return this.getFirst({ external_id: externalId });
    }

    /**
     * Retrieves a worklist by its innovxcare ID.
     */
    async getByInnovxcareId(innovxcareId: string): Promise<any | null> {
        loggerService.info('WorklistRepository.getByInnovxcareId called.');
        return this.getFirst({ innovxcare_id: innovxcareId });
    }

    async updateWorklist(worklistId: string, updates: Partial<WorklistModel>): Promise<void> {
        loggerService.info('WorklistRepository.update called.');
        try {
            const updatePayload: any = {};
            if (updates.isDeleted !== undefined) {
                updatePayload.is_deleted = updates.isDeleted ? 1 : 0;
            }
            if (Object.keys(updatePayload).length === 0) {
                loggerService.info('No fields to update worklist.');
                return;
            }
            await this.update({ id: worklistId }, updatePayload);
            loggerService.info(`Worklist updated: ${worklistId}`);
        } catch (error) {
            loggerService.error(`WorklistRepository.update Error: ${inspect(error)}`);
            throw error;
        }
    }

    /**
     * Update PACS sync status of pending items
     */
    async updateStatusOfPendingItems(id: string, status: string, note?: string): Promise<void> {
        loggerService.info('WorklistRepository.updateStatusOfPendingItems called.');

        if (!id) return;

        if (status === CONSTANT.PACS_SYNC_STATUS.NOT_STARTED) {
            await knex('tb_worklist')
                .insert({
                    id,
                    mwl_created: 1,
                    mwl_created_at: knex.fn.now(),
                    retry_count: 0,
                    last_error: null,
                })
                .onConflict('id')
                .merge({
                    mwl_created: 1,
                    mwl_created_at: knex.fn.now(),
                    retry_count: 0,
                    last_error: null,
                });
        } else {
            const errorMsg = (note ?? 'MWL not created').toString();

            await knex('tb_worklist')
                .insert({
                    id,
                    mwl_created: 0,
                    retry_count: 1,
                    last_error: errorMsg,
                })
                .onConflict('id')
                .merge({
                    mwl_created: 0,
                    retry_count: knex.raw('retry_count + 1'),
                    last_error: errorMsg,
                });
        }
    }
}

export default new WorklistRepository();
