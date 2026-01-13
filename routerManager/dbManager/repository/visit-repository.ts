/**
 * @file  [visit-repository.ts]
 * @description DB operations on tb_visit table
 */

import { PatientVisitModel } from '../../modelsManager';
import crypto from 'crypto';
import { loggerService } from '../../utilities';
import { inspect } from 'util';
import knex from '../knex';
import { RepositoryBase } from './repository-base';

class VisitRepository  extends RepositoryBase {
    constructor() {
        super(knex, 'tb_visit');
    }

    /**
     * Inserts a visit record into the local database.
     * Uses external_id for conflict detection.
     */
    async create(visit: PatientVisitModel): Promise<string> {
        loggerService.info('VisitRepository.create called.');
        const id = crypto.randomUUID();

        try {
            await this.insert({
                id,
                status: visit?.patientVisit?.visitStatus,
                patient_id: visit?.patient?.id,
                innovxcare_id: visit?.patientVisit?.innovxcareId ?? null,
                external_id: visit?.patientVisit?.id,
            });

            return id;
        } catch (error) {
            loggerService.error(`VisitRepository.create Error: ${inspect(error)}`);
            throw error;
        }
    }

    /**
     * Retrieves a visit by its external ID.
     */
    async getByExternalId(externalId: string): Promise<any | null> {
        loggerService.info('VisitRepository.getByExternalId called.');
        return this.getFrist({ external_id: externalId });
    }

    /**
     * Optionally, get visits by patient ID.
     */
    async getByPatientId(patientId: string): Promise<any[]> {
        loggerService.info('VisitRepository.getByPatientId called.');
        return this.getFrist({ patient_id: patientId });
    }
}

export default new VisitRepository();
