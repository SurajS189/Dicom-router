/**
 * @file  patient-service.ts
 * @description Provides methods to interact with the patient table in the database.
 * @author Quest-Global  
 */

import knex from '../client';
import { loggerService, TABLES } from '../../utilities';
import { ENVIRONMENT } from '../../configurationManager';
import { fileURLToPath } from 'url';
const __filename = fileURLToPath(import.meta.url);
const logger = loggerService.createLogger(__filename);

// Service class for handling patient-related database operations.
class PatientService {

  /**
   * Inserts a new patient record into the database.
   *
   * @param {any} data - The patient data to insert. Must match the schema of the `patient` table.
   * @param {string} [returnFields='*'] - Fields to return after insertion (default is all).
   * @returns {Promise<any>} - Return a promise.
   */
  async create(data: any, returnFields: string = '*'): Promise<any> {
    logger.info(`PatientService.createPatient called`);
    return knex(`${ENVIRONMENT.DATABASE_SCHEMA}.${TABLES.PATIENT}`)
      .insert(data)
      .returning(returnFields);
  }
}

export default new PatientService();
