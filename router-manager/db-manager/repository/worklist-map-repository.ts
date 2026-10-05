/**
 * @file  [worklist-map-repository.ts]
 * @description DB operations for tb_worklist_map table
 */

import crypto from 'crypto';
import { loggerService } from '../../utilities';
import { inspect } from 'util';
import knex from '../knex';
import { RepositoryBase } from './repository-base';
import { runWithRetry } from '../utilities';

class WorklistMapRepository extends RepositoryBase {
    constructor() {
        super(knex, 'tb_worklist_map');
    }

    /**
     * Inserts or updates a worklist ↔ study_instance mapping.
     * study_instance_id uniquely identifies a row.
     *
     * @param worklistId - Worklist identifier
     * @param studyInstanceId - Study Instance UID
     * @param order - accession number and patient id from the .wl, used to match scans
     *                from machines that do not reuse the worklist's StudyInstanceUID
     */
    async insertOrUpdate(worklistId: string, studyInstanceId: string, order: { accessionNumber?: string; patientId?: string } = {}): Promise<void> {
        loggerService.info('WorklistMapRepository.insertOrUpdate called.');

        try {
            const id = crypto.randomUUID();

            await runWithRetry(() =>
                knex(this.tableName)
                    .insert({
                        id,
                        worklist_id: worklistId,
                        study_instance_id: studyInstanceId,
                        accession_number: order.accessionNumber || null,
                        patient_id: order.patientId || null,
                        updated_at: knex.fn.now(),
                    })
                    .onConflict('study_instance_id')
                    .merge({
                        worklist_id: worklistId,
                        ...(order.accessionNumber ? { accession_number: order.accessionNumber } : {}),
                        ...(order.patientId ? { patient_id: order.patientId } : {}),
                        updated_at: knex.fn.now(),
                    }),
            );
        } catch (error) {
            loggerService.error(`WorklistMapRepository.insertOrUpdate error: ${inspect(error)}`);
            throw error;
        }
    }

    /**
     * Retrieves mapping by study instance id.
     *
     * @param studyInstanceId - Study Instance UID
     * @returns Mapping row or null
     */
    async getByStudyInstanceId(studyInstanceId: string): Promise<string | null> {
        loggerService.info('WorklistMapRepository.getByStudyInstanceId called.');

        try {
            const row = await this.getFirst({
                study_instance_id: studyInstanceId,
            });

            return row?.worklist_id || null;
        } catch (error) {
            loggerService.error(`WorklistMapRepository.getByStudyInstanceId error: ${inspect(error)}`);
            throw error;
        }
    }

    /**
     * Retrieves the worklist a .wl was written for, by its accession number. When the scan
     * carries a PatientID it must match too, so a reused or colliding accession can never
     * attach images to another patient's order.
     *
     * @param accessionNumber - AccessionNumber from the scan
     * @param patientId - PatientID from the scan, if any
     * @returns worklist id or null
     */
    async getByAccessionNumber(accessionNumber: string, patientId?: string): Promise<string | null> {
        loggerService.info('WorklistMapRepository.getByAccessionNumber called.');

        try {
            const row = await knex(this.tableName)
                .select('worklist_id')
                .where({ accession_number: accessionNumber })
                .modify((query) => {
                    if (patientId) query.andWhere({ patient_id: patientId });
                })
                .orderBy('updated_at', 'desc')
                .first();

            return row?.worklist_id || null;
        } catch (error) {
            loggerService.error(`WorklistMapRepository.getByAccessionNumber error: ${inspect(error)}`);
            throw error;
        }
    }
}

export default new WorklistMapRepository();
