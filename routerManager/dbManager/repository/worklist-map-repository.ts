/**
 * @file  [worklist-map-repository.ts]
 * @description DB operations for tb_worklist_map table
 */

import { getDb } from '../dbInfra/connection';
import { runWithRetry } from '../utilities/run-with-retry';
import crypto from 'crypto';
import { loggerService } from '../../utilities';
import { inspect } from 'util';

class WorklistMapRepository {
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
            await runWithRetry(async() => {
                const db = await getDb();
                const id = crypto.randomUUID();

                const stmt = await db.prepare(`
          INSERT INTO tb_worklist_map (
            id, worklist_id, study_instance_id
          ) VALUES (?, ?, ?)
          ON CONFLICT(study_instance_id) DO UPDATE SET
            worklist_id = excluded.worklist_id,
            updated_at = datetime('now')
        `);

                await stmt.run(id, worklistId, studyInstanceId);
                await stmt.finalize();

                await db.exec('PRAGMA wal_checkpoint(FULL);');
            });
        } catch (error) {
            loggerService.error(`WorklistMapRepository: insertOrUpdate error: ${inspect(error)}`);
            throw error;
        }
    }

    /**
     * Retrieves mapping by study instance id.
     *
     * @param studyInstanceId - Study Instance UID
     * @returns Mapping row or null
     */
    async getByStudyInstanceId(studyInstanceId: string): Promise<any | null> {
        loggerService.info('WorklistMapRepository.getByStudyInstanceId called.');
        try {
            return await runWithRetry(async() => {
                const db = await getDb();

                const row = await db.get(`SELECT worklist_id FROM tb_worklist_map WHERE study_instance_id = ?`, [studyInstanceId]);

                return row?.worklist_id || null;
            });
        } catch (error) {
            loggerService.error(`WorklistMapRepository: getByStudyInstanceId error: ${inspect(error)}`);
            throw error;
        }
    }
}

export default new WorklistMapRepository();
