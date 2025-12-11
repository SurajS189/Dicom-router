/**
 * @file  [worklist-repository.ts]
 * @description DB operations on tb_visit table
 */

import { getDb } from '../dbInfra/connection';
import { runWithRetry } from '../utilities/run-with-retry';
import { CONSTANT, loggerService } from '../../utilities';
import { ServiceRequestModel, WorklistModel } from '../../modelsManager';
import crypto from 'crypto';
import { inspect } from 'util';

class WorklistRepository {
    async insert(serviceRequest: ServiceRequestModel): Promise<void> {
        loggerService.info('WorklistRepository.insert called.');
        try {
            const id = crypto.randomUUID();
            await runWithRetry(async() => {
                const db = await getDb();

                const stmt = await db.prepare(`
                    INSERT INTO tb_worklist (
                        id, study_date, modality, anatomy, study_description,
                        reporting_doctor, institution_name, patient_name, patient_id,
                        patient_sex, patient_age, study_number, study_uuid,
                        pacs_sync_status, router_id, is_deleted, innovxcare_id, visit_id, external_id,
                        source, transfer_status
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT DO NOTHING
                `);

                await stmt.run(
                    id,
                    serviceRequest?.worklist?.studyDate,
                    serviceRequest?.worklist?.modality,
                    serviceRequest?.worklist?.anatomy,
                    serviceRequest?.worklist?.studyDescription,
                    serviceRequest?.worklist?.reportingDoctor,
                    serviceRequest?.worklist?.institutionName,
                    serviceRequest?.worklist?.patientName,
                    serviceRequest?.worklist?.patientID,
                    serviceRequest?.worklist?.patientSex,
                    serviceRequest?.worklist?.patientAge,
                    serviceRequest?.worklist?.studyNumber,
                    serviceRequest?.worklist?.studyUUID,
                    serviceRequest?.worklist?.pacsSyncStatus,
                    serviceRequest?.worklist?.routerId,
                    serviceRequest?.worklist?.isDeleted ? 1 : 0,
                    serviceRequest?.worklist?.innovxcareId,
                    serviceRequest?.visit?.id,
                    serviceRequest?.worklist?.id,
                    serviceRequest?.worklist?.source,
                    serviceRequest?.worklist?.transferStatus
                );

                await stmt.finalize();
                return id;
            });
        } catch (error) {
            loggerService.error(`WorklistRepository.insert: Error inserting worklist into database: ${inspect(error)}`);
            throw error;
        }
    }
    async bulkInsert(worklists: WorklistModel[]): Promise<void> {
        loggerService.info('WorklistRepository.bulkInsert called.');
        const db = await getDb();

        try {
            await runWithRetry(async() => {
                await db.run('BEGIN TRANSACTION');

                const stmt = await db.prepare(`
                    INSERT OR IGNORE INTO tb_worklist (
                        id,
                        study_date,
                        modality,
                        anatomy,
                        study_description,
                        reporting_doctor,
                        institution_name,
                        patient_name,
                        patient_id,
                        patient_sex,
                        patient_age,
                        study_number,
                        study_uuid,
                        pacs_sync_status,
                        router_id,
                        is_deleted,
                        innovxcare_id,
                        source,
                        transfer_status
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT DO NOTHING
                `);

                for (const worklist of worklists) {
                    await stmt.run(
                        crypto.randomUUID(),
                        worklist?.studyDate,
                        worklist?.modality,
                        worklist?.anatomy,
                        worklist?.studyDescription,
                        worklist?.reportingDoctor,
                        worklist?.institutionName,
                        worklist?.patientName,
                        worklist?.patientID,
                        worklist?.patientSex,
                        worklist?.patientAge,
                        worklist?.studyNumber,
                        worklist?.studyUUID,
                        worklist?.pacsSyncStatus,
                        worklist?.routerId,
                        worklist?.isDeleted ? 1 : 0,
                        worklist?.id,
                        worklist?.source,
                        worklist?.transferStatus
                    );
                }

                await stmt.finalize();
                await db.run('COMMIT');
            });
        } catch (error) {
            await db.run('ROLLBACK');
            loggerService.error(`WorklistRepository.bulkInsert failed: ${inspect(error)}`);
            throw error;
        }
    }

    async updateStatusOfPendingItems(id: string, status: string, note?: string): Promise<void> {
        loggerService.info('WorklistRepository.updateStatusOfPendingItems called.');
        try {
            if (!id) return;

            await runWithRetry(async() => {
                const db = await getDb();

                if (status === CONSTANT.PACS_SYNC_STATUS.STARTED) {
                    const stmt = await db.prepare(`
                    INSERT INTO tb_mwl_status (id, mwl_created, mwl_created_at, retry_count, last_error)
                    VALUES (?, 1, datetime('now'), 0, NULL)
                    ON CONFLICT(id) DO UPDATE SET
                        mwl_created    = 1,
                        mwl_created_at = datetime('now'),
                        retry_count    = 0,
                        last_error     = NULL
                    `);

                    await stmt.run(id);
                    await stmt.finalize();
                } else {
                    const stmt = await db.prepare(`
                    INSERT INTO tb_mwl_status (id, mwl_created, retry_count, last_error)
                    VALUES (?, 0, 1, ?)
                    ON CONFLICT(id) DO UPDATE SET
                        mwl_created = 0,
                        retry_count = tb_mwl_status.retry_count + 1,
                        last_error  = ?
                    `);

                    const errorMsg = (note ?? 'MWL not created').toString();
                    await stmt.run(id, errorMsg, errorMsg);
                    await stmt.finalize();
                }
            });
        } catch (error) {
            loggerService.error(`WorklistRepository.updateStatusOfPendingItems failed: ${inspect(error)}`);
            throw error;
        }
    }
}

export default new WorklistRepository();
