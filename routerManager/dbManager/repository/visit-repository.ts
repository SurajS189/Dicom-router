/**
 * @file  [visit-repository.ts]
 * @description DB operations on tb_visit table
 */

import { getDb } from '../dbInfra/connection';
import PatientRepository from './patient-repository';
import { runWithRetry } from '../dbInfra/dbUtil';
import { VisitModel } from '../../modelsManager';
import crypto from 'crypto';

class VisitRepository {

    /**
   * Inserts a visit record into the local SQLite database.
   * If the patient has an external `innovxcareId`, it resolves it to the corresponding local ID.
   *
   * @param visit - The visit data conforming to the `VisitModel` interface.
   * @returns A promise that resolves when the visit is successfully inserted.
   * @throws Will throw an error if database operations fail.
   */
    async insert(visit: VisitModel): Promise<void> {
        console.log('VisitRepository.insert called.');
        try {
            await runWithRetry(async () => {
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
                console.log('Insert result:', result);
                await stmt.finalize();
                await db.exec('PRAGMA wal_checkpoint(FULL);');

            });
        } catch (error) {
            console.error('VisitRepository.insert, Error inserting visit into DB:', error);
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
        console.log('PatientRepository.getByInnovxcareId called.');
        try {
            return await runWithRetry(async () => {
                const db = await getDb();
                const row = await db.get(`SELECT * FROM tb_visit WHERE external_id = ?`, [externalId]);

                return row;
            });
        } catch (error) {
            console.error('PatientRepository: getByInnovxcareId error:', error);
            throw error;
        }
    }
}

export default new VisitRepository();
