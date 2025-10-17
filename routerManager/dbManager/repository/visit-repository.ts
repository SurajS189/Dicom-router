/**
 * @file  [visit-repository.ts]
 * @description DB operations on tb_visit table
 */

import { getDb } from '../dbInfra/connection';
import { v4 as uuidv4 } from 'uuid';
import PatientRepository from './patient-repository';
import { runWithRetry } from '../dbInfra/dbUtil';
import { VisitModel } from '../../modelsManager';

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
                let localPatient = null;

                if (visit?.patient?.id) {
                    localPatient = await PatientRepository.getByInnovxcareId(visit.patient.id);
                }

                const stmt = await db.prepare(`
                    INSERT INTO tb_visit (
                    id, status, patient_id, innovxcare_id, external_id
                    ) VALUES (?, ?, ?, ?, ?)
                    ON CONFLICT(external_id) DO NOTHING
                `);

                await stmt.run(
                    uuidv4(),
                    visit?.patientVisit?.visitStatus,
                    localPatient?.id,
                    visit?.patientVisit?.innovxcareId ?? null,
                    visit.patientVisit.id
                );

                await stmt.finalize();
            });
        } catch (error) {
            console.error('VisitRepository.insert, Error inserting visit into DB:', error);
            throw error;
        }
    }
}

export default new VisitRepository();
