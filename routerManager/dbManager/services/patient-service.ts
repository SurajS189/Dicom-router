/**
 * @file  [patient-service.ts]
 * @description DB operations on tb_patient table
 * @author Quest-Global
 */

import { PatientClient } from '../../apiManager';
import { PatientRepository } from '../repository';
import { formatGenderForAPI } from '../../utilities';
import { PatientModel } from '../../modelsManager';

class PatientService {
    async createAndStorePatient(patientData: PatientModel) {
        console.log('PatientService.createAndStorePatient called.');
        let innovxcareId: string | undefined = undefined;

        try {
            const apiPatientData: PatientModel = {
                ...patientData,
                gender: formatGenderForAPI(patientData?.gender) ?? undefined,
                id: undefined,
            };
            const response = await PatientClient.registerPatient(apiPatientData);
            console.log(response);
            innovxcareId = response?.data?.[0]?.id;
            const patientToSave: PatientModel = {
                ...patientData,
                innovxcareId,
            };
            await PatientRepository.insert(patientToSave);
            return response;
        } catch (err) {
            console.error('PatientService: createAndStorePatient, error :', err);
            throw err;
        }
    }

    /**
     * Get patient details by local ID or external innovxcareId.
     */
    async getPatientDetails(options: { externalId?: string; innovxcareId?: string }): Promise<PatientModel | undefined> {
        console.log('PatientService.getPatientDetails called.');

        try {
            if (options.externalId) {
                return await PatientRepository.getByExternalId(options.externalId);
            }

            if (options.innovxcareId) {
                return await PatientRepository.getByInnovxcareId(options.innovxcareId);
            }

            throw new Error('Either id or innovxcareId must be provided.');
        } catch (err) {
            console.error('PatientService: getPatientDetails error:', err);
            throw err;
        }
    }

}
export default new PatientService();
