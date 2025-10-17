/**
 * @file  [patient-service.ts]
 * @description DB operations on tb_patient table
 * @author Quest-Global
 */

import { PatientClient } from '../../apiManager';
import { PatientRepository } from '../repository';
import { PatientModel } from '../../modelsManager/create.patient.model';
import { formatGenderForAPI } from '../../utilities';

class PatientService {
    async createAndStorePatient(patientData: PatientModel) {
        console.log('PatientService.createAndStorePatient called.');
        let innovxcareId: string | undefined = undefined;

        try {
            const apiPatientData: PatientModel = {
                ...patientData,
                gender: formatGenderForAPI(patientData?.gender) ?? undefined,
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
}
export default new PatientService();
