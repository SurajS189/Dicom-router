/**
 * @file  [patient-repository.ts]
 * @description DB operations on tb_patient table
 * @author Quest-Global
 */

import { PatientModel } from '../../models-manager';
import crypto from 'crypto';
import { loggerService } from '../../utilities';
import { inspect } from 'util';
import knex from '../knex';
import { RepositoryBase } from './repository-base';

const maskUid = (uid?: string): string => {
    if (!uid) return '';
    if (uid.length <= 4) return uid;
    return `${uid.slice(0, 4)}${'x'.repeat(uid.length - 4)}`;
};

class PatientRepository extends RepositoryBase {
    constructor() {
        super(knex, 'tb_patient');
    }
    /**
     * Inserts a new patient record into the local SQLite database.
     */
    async create(patient: PatientModel): Promise<string> {
        loggerService.info('PatientRepository.create called.');
        try {
            const id = crypto.randomUUID();

            await this.insert({
                id,
                name: patient.name,
                email: patient.email,
                address: patient.address,
                phone: patient.phone,
                gender: patient.gender,
                dob: patient.dob,
                emergency_contact: patient.emergencyContact,
                uid_number: maskUid(patient.uidNumber),
                innovxcare_id: patient.innovxcareId,
                external_id: patient.id,
            });

            return id;
        } catch (error) {
            loggerService.error(`PatientRepository: create error: ${inspect(error)}`);
            throw error;
        }
    }

    /**
     * Retrieves the local patient ID using the external innovxcare_id.
     */
    async getByInnovxcareId(innovxcareId: string): Promise<any> {
        loggerService.info('PatientRepository: getByInnovxcareId called.');
        return this.getFirst({ innovxcare_id: innovxcareId });
    }

    /**
     * Retrieves the local patient record using external_id.
     */
    async getByExternalId(externalId: string): Promise<any> {
        loggerService.info('PatientRepository: getByExternalId called.');
        return this.getFirst({ external_id: externalId });
    }
}

export default new PatientRepository();
