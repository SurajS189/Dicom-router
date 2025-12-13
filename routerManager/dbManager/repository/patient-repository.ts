/**
 * @file  [patient-repository.ts]
 * @description DB operations on tb_patient table
 * @author Quest-Global
 */

import { getDb } from '../dbInfra/connection';
import { runWithRetry } from '../utilities/run-with-retry';
import { PatientModel } from '../../modelsManager';
import crypto from 'crypto';
import { loggerService } from '../../utilities';
import { inspect } from 'util';

class PatientRepository {
    /**
   * Inserts a new patient record into the local SQLite database.
   *
   * @param patient - The patient data to insert, matching the PatientModel interface.
   * @returns A promise that resolves when the insert is complete.
   */
    async insert(patient: PatientModel): Promise<void> {
        loggerService.info('PatientRepository.insert called.');
        try {
            const id = crypto.randomUUID();
            await runWithRetry(async() => {
                const db = await getDb();

                const stmt = await db.prepare(`
                    INSERT INTO tb_patient (
                    id, name, email, address, phone, gender, dob, emergency_contact,
                    aadhaar_no, innovxcare_id, external_id
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT DO NOTHING
                `);

                await stmt.run(
                    id,
                    patient.name,
                    patient.email,
                    patient.address,
                    patient.phone,
                    patient.gender,
                    patient.dob,
                    patient.emergencyContact,
                    patient.aadhaarNo,
                    patient.innovxcareId,
                    patient.id
                );
                await stmt.finalize();
                await db.exec('PRAGMA wal_checkpoint(FULL);');
                return id;
            });
        } catch (error) {
            loggerService.error(`PatientRepository: insert Error inserting patient into database: ${inspect(error)}`);
            throw error;
        }
    }

    /**
   * Retrieves the local patient ID using the external `innovxcare_id`.
   *
   * @param innovxcareId - The external system's ID to search for.
   * @returns A promise that resolves to the local patient ID if found, or null if not found.
   */
    async getByInnovxcareId(innovxcareId: string): Promise<any> {
        loggerService.info('PatientRepository.getByInnovxcareId called.');
        try {
            return await runWithRetry(async() => {
                const db = await getDb();

                const result = await db.get<{ id: string }>(
                    `SELECT id FROM tb_patient WHERE innovxcare_id = ?`,
                    [innovxcareId]
                );

                return result;
            });
        } catch (error) {
            loggerService.error(`PatientRepository: getByInnovxcareId Error inserting patient into database: ${inspect(error)}`);
            throw error;
        }
    }

    /**
     * Retrieves the local patient record using the external `external_id`.
     *
     * @param externalId - The external system's ID used to locate the patient.
     * @returns A promise that resolves to the patient record if found, or null if not found.
     */
    async getByExternalId(externalId: string): Promise<any> {
        loggerService.info('PatientRepository.getByExternalId called.');
        try {
            return await runWithRetry(async() => {
                const db = await getDb();
                const row = await db.get(`SELECT * FROM tb_patient WHERE external_id = ?`, [externalId]);

                return row;
            });
        } catch (error) {
            loggerService.error(`PatientRepository: getByExternalId error: ${inspect(error)}`);
            throw error;
        }
    }
}
export default new PatientRepository();
