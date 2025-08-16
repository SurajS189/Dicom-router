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

class PatientVisitService {
    async create(data: any, returnFields = '*') {
        logger.info(`PatientVisitService.createPatientVisit called`);
        return knex(`${ENVIRONMENT.DATABASE_SCHEMA}.${TABLES.PATIENT_VISIT}`).insert(data).returning(returnFields);
    }
}
export default new PatientVisitService();