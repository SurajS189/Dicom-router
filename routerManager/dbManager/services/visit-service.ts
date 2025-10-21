/**
 * @file [visit-service.ts]
 * @description Handles business logic for visit creation
 */

import { PatientClient } from '../../apiManager';
import { PatientModel, VisitModel } from '../../modelsManager';
import { formatGenderForAPI } from '../../utilities';
import { PatientRepository, VisitRepository } from '../repository';

class VisitService {
    async createAndStoreVisit(visitData: VisitModel): Promise<void> {
        console.log('VisitService.createAndStoreVisit called.');

        let innovxcare_id: string | undefined = undefined;

        try {
            const patient = await PatientRepository.getByExternalId(visitData?.patient?.id ?? '');
            if (!patient && visitData?.patient) {
                const apiPatientData: PatientModel = {
                    ...visitData.patient,
                    gender: formatGenderForAPI(visitData?.patient?.gender) ?? undefined,
                    id: undefined,
                };
                const response = await PatientClient.registerPatient(apiPatientData);
                patient.innovxcare_id = response?.data?.[0]?.id;
                
                const patientToSave: PatientModel = {
                    ...visitData?.patient,
                    innovxcareId: patient?.innovxcare_id,
                };
                await PatientRepository.insert(patientToSave);
            }
            const apiVisitData : VisitModel = {
                ...visitData,
                patient: {
                    id: patient?.innovxcare_id,
                }
            }

            const response = await PatientClient.createVisit(apiVisitData);
            innovxcare_id = response?.data?.[0]?.id;

            const visitToSave: VisitModel = {
                ...visitData,
                patientVisit: {
                    ...visitData.patientVisit,
                    innovxcareId: innovxcare_id,
                },
                patient: {
                    innovxcareId: patient?.innovxcare_id,
                    id: patient?.id,
                }
            };
            await VisitRepository.insert(visitToSave);
            return response;
        } catch (err) {
            console.error('VisitService: createAndStoreVisit, Failed to store visit locally:', err);
            throw err;
        }
    }
}
export default new VisitService();
