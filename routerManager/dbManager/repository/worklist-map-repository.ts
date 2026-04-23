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
     */
    async insertOrUpdate(worklistId: string, studyInstanceId: string): Promise<void> {
        loggerService.info('WorklistMapRepository.insertOrUpdate called.');

        try {
            const id = crypto.randomUUID();

            await runWithRetry(() =>
                knex(this.tableName)
                    .insert({
                        id,
                        worklist_id: worklistId,
                        study_instance_id: studyInstanceId,
                        updated_at: knex.fn.now(),
                    })
                    .onConflict('study_instance_id')
                    .merge({
                        worklist_id: worklistId,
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
}

export default new WorklistMapRepository();
