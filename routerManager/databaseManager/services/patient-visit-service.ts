/**
 * @file  [patient-visit-service.js]
 * @description This is for patient visit table services
 * @author Quest-Global
 */

import { ENVIRONMENT } from '../../configurationManager';
import { loggerService, TABLES } from '../../utilities';
import knex from '../client';
import { fileURLToPath } from 'url';
const __filename = fileURLToPath(import.meta.url);
const logger = loggerService.createLogger(__filename);

// Service class for handling patient-visit-related database operations.
class PatientVisitService {

   /**
   * Creates a new patient visit record in the database.
   *
   * @param {any} data - The data object representing a patient visit. Must match the schema of the `patient_visit` table.
   * @param {string} [returnFields='*'] - The columns to return from the insert query.
   * @returns {Promise<any>} - Return a promise.
   */
    async create(data: any, returnFields = '*') {
        logger.info(`PatientVisitService.createPatientVisit called`);
        return knex(`${ENVIRONMENT.DATABASE_SCHEMA}.${TABLES.PATIENT_VISIT}`).insert(data).returning(returnFields);
    }
}
export default new PatientVisitService();