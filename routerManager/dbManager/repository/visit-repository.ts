/**
 * @file  [visit-repository.ts]
 * @description DB operations on tb_visit table
 */

import { getDb } from '../dbInfra/connection';
import { VisitModel } from '../../hl7Manager/types/create.visit.model';
import { v4 as uuidv4 } from 'uuid';
import PatientRepository from './patient-repository';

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
        try {
            const db = await getDb();
            let localPatientId = null;

            if (visit?.patient?.id) {
                localPatientId = await PatientRepository.getLocalIdByInnovxcareId(visit.patient.id);
            }

            const stmt = await db.prepare(`
        INSERT INTO tb_visit (
          id, status, patient_id, innovxcare_id
        ) VALUES (?, ?, ?, ?)
      `);

            await stmt.run(
                uuidv4(),
                visit?.patientVisit?.visitStatus,
                localPatientId,
                visit?.patientVisit?.innovxcareId ?? null,
            );

            await stmt.finalize();
        } catch (error) {
            console.error('Error inserting visit into DB:', error);
            throw error;
        }
    }
}

export default new VisitRepository();
