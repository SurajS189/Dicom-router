/**
 * @file  [patient-service.ts]
 * @description Provides methods to interact with the patient table in the database.
 * @author Quest-Global  
 */

import knex from '../client';
import { ENVIRONMENT, TABLES } from '../../utilities';

class PatientService {
  async create(data: any, returnFields: string = '*'): Promise<any> {
    console.log(`PatientService.createPatient called`);
    return knex(`${ENVIRONMENT.DATABASE_SCHEMA}.${TABLES.PATIENT}`)
      .insert(data)
      .returning(returnFields);
  }
}

export default new PatientService();
