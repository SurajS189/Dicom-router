/**
 * @file  patient-service.ts
 * @description Provides methods to interact with the patient table in the database.
 * @author Quest-Global  
 */

import knex from '../client';
import { TABLES } from '../../utilities';
import { ENVIRONMENT } from '../../configurationManager';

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
    console.log(`PatientService.createPatient called`);
    return knex(`${ENVIRONMENT.DATABASE_SCHEMA}.${TABLES.PATIENT}`)
      .insert(data)
      .returning(returnFields);
  }
}

export default new PatientService();
