/**
 * @file  [visit-repository.ts]
 * @description DB operations on tb_visit table
 */

import { getDb } from '../dbInfra/connection';
import { runWithRetry } from '../dbInfra/dbUtil';
import { PatientVisitModel } from '../../modelsManager';
import crypto from 'crypto';
import { loggerService } from '../../utilities';
import { inspect } from 'util';

class VisitRepository {

    /**
   * Inserts a visit record into the local SQLite database.
   * If the patient has an external `innovxcareId`, it resolves it to the corresponding local ID.
   *
   * @param visit - The visit data conforming to the `PatientVisitModel` interface.
   * @returns A promise that resolves when the visit is successfully inserted.
   * @throws Will throw an error if database operations fail.
   */
    async insert(visit: PatientVisitModel): Promise<void> {
        loggerService.info('VisitRepository.insert called.');
        try {
            await runWithRetry(async() => {
                const db = await getDb();

                const stmt = await db.prepare(`
                    INSERT INTO tb_visit (
                    id, status, patient_id, innovxcare_id, external_id
                    ) VALUES (?, ?, ?, ?, ?)
                    ON CONFLICT DO NOTHING
                `);

                const result = await stmt.run(
                    crypto.randomUUID(),
                    visit?.patientVisit?.visitStatus,
                    visit?.patient?.id,
                    visit?.patientVisit?.innovxcareId ?? null,
                    visit?.patientVisit?.id
                );
                await stmt.finalize();
                await db.exec('PRAGMA wal_checkpoint(FULL);');

            });
        } catch (error) {
            loggerService.error(`VisitRepository.insert, Error inserting visit into DB: ${inspect(error)}`);
            throw error;
        }
    }

    /**
     * Retrieves the local visit record using the external `external_id`.
     *
     * @param externalId - The external system's ID used to locate the visit.
     * @returns A promise that resolves to the visit record if found, or null if not found.
     */
    async getByExternalId(externalId: string): Promise<any> {
        loggerService.info('VisitRepository.getByExternalId called.');
        try {
            return await runWithRetry(async() => {
                const db = await getDb();
                const row = await db.get(`SELECT * FROM tb_visit WHERE external_id = ?`, [externalId]);

                return row;
            });
        } catch (error) {
            loggerService.error(`VisitRepository: getByExternalId error: ${inspect(error)}`);
            throw error;
        }
    }
}

export default new VisitRepository();
