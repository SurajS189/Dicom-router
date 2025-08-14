/**
 * @file  [patient-visit-service.js]
 * @description This is for patient visit table services
 * @author Quest-Global
 */

import { ENVIRONMENT } from '../../configurationManager';
import { TABLES } from '../../utilities';
import knex from '../client';

class PatientVisitService {
    async create(data: any, returnFields = '*') {
        console.log(`PatientVisitService.createPatientVisit called`);
        return knex(`${ENVIRONMENT.DATABASE_SCHEMA}.${TABLES.PATIENT_VISIT}`).insert(data).returning(returnFields);
    }
}
export default new PatientVisitService();