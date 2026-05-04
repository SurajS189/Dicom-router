/**
 * @file  [patient-service.ts]
 * @description DB operations on tb_patient table
 * @author Quest-Global
 */

import { PatientClient } from '../../api-manager';
import { PatientRepository } from '../repository';
import { formatGenderForAPI, loggerService } from '../../utilities';
import { PatientModel } from '../../models-manager';
import { inspect } from 'util';

class PatientService {
    async createAndStorePatient(patientData: PatientModel) {
        loggerService.info('PatientService.createAndStorePatient called.');
        let innovxcareId: string | undefined = undefined;

        try {
            const apiPatientData: PatientModel = {
                ...patientData,
                gender: formatGenderForAPI(patientData?.gender) ?? undefined,
                id: undefined,
                hospitalPatientId: String(patientData?.id),
            };
            const response = await PatientClient.registerPatient(apiPatientData);
            innovxcareId = response?.data?.[0]?.id;
            const patientToSave: PatientModel = {
                ...patientData,
                innovxcareId,
            };
            await PatientRepository.create(patientToSave);
            return response;
        } catch (error) {
            loggerService.error(`PatientService: createAndStorePatient, error: ${inspect(error)}`);
            throw error;
        }
    }

    /**
     * Get patient details by local ID or external innovxcareId.
     */
    async getPatientDetails(options: { externalId?: string; innovxcareId?: string }): Promise<any> {
        loggerService.info('PatientService.getPatientDetails called.');

        try {
            if (options.externalId) {
                return await PatientRepository.getByExternalId(options.externalId);
            }

            if (options.innovxcareId) {
                return await PatientRepository.getByInnovxcareId(options.innovxcareId);
            }

            throw new Error('Either id or innovxcareId must be provided.');
        } catch (error) {
            loggerService.error(`PatientService: getPatientDetails error: ${inspect(error)}`);
            throw error;
        }
    }

}
export default new PatientService();
