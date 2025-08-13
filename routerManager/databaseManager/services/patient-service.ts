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

class PatientService {
  async create(data: any, returnFields: string = '*'): Promise<any> {
    logger.info(`PatientService.createPatient called`);
    return knex(`${ENVIRONMENT.DATABASE_SCHEMA}.${TABLES.PATIENT}`)
      .insert(data)
      .returning(returnFields);
  }
}

export default new PatientService();
