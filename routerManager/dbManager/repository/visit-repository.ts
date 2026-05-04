/**
 * @file  [visit-repository.ts]
 * @description DB operations on tb_visit table
 */

import { PatientVisitModel, VisitModel } from '../../models-manager';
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
     * Updates visit is_active based on visit ID.
     */
    async updateVisit(visitId: string, updates: VisitModel): Promise<string> {
        loggerService.info('VisitRepository.update called.');
        try {
            await this.update({ id: visitId }, {
                is_active: updates?.isActive,
            });

            return visitId;
        } catch (error) {
            loggerService.error(`VisitRepository.update Error: ${inspect(error)}`);
            throw error;
        }
    }

    /**
     * Retrieves a visit by its external ID.
     */
    async getByExternalId(externalId: string): Promise<any | null> {
        loggerService.info('VisitRepository.getByExternalId called.');
        return this.getFirst({ external_id: externalId });
    }

    /**
     * Retrieves a visit by its innovxcare ID.
     */
    async getByInnovxcareId(innovxcareId: string): Promise<any | null> {
        loggerService.info('VisitRepository.getByInnovxcareId called.');
        return this.getFirst({ innovxcare_id: innovxcareId });
    }

    /**
     * Optionally, get visits by patient ID.
     */
    async getByPatientId(patientId: string): Promise<any[]> {
        loggerService.info('VisitRepository.getByPatientId called.');
        return this.getFirst({ patient_id: patientId });
    }
}

export default new VisitRepository();
