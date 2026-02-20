/**
 * @file [visit-service.ts]
 * @description Handles business logic for visit creation
 */

import { inspect } from 'util';
import { PatientClient } from '../../apiManager';
import { PatientModel, PatientVisitModel } from '../../modelsManager';
import { formatGenderForAPI, loggerService } from '../../utilities';
import { PatientRepository, VisitRepository } from '../repository';

class VisitService {
    async createAndStoreVisit(visitData: PatientVisitModel): Promise<void> {
        loggerService.info('VisitService.createAndStoreVisit called.');

        let innovxcare_id: string | undefined = undefined;

        try {
            const patient = await PatientRepository.getByExternalId(visitData?.patient?.id ?? '');
            if (!patient && visitData?.patient) {
                const apiPatientData: PatientModel = {
                    ...visitData.patient,
                    gender: formatGenderForAPI(visitData?.patient?.gender) ?? undefined,
                    id: undefined,
                    hospitalPatientId: String(visitData?.patient?.id),
                };
                const response = await PatientClient.registerPatient(apiPatientData);
                patient.innovxcare_id = response?.data?.[0]?.id;

                const patientToSave: PatientModel = {
                    ...visitData?.patient,
                    innovxcareId: patient?.innovxcare_id,
                };
                await PatientRepository.create(patientToSave);
            }
            const apiVisitData: PatientVisitModel = {
                ...visitData,
                patient: {
                    id: patient?.innovxcare_id,
                }
            };

            const response = await PatientClient.createVisit(apiVisitData);
            innovxcare_id = response?.data?.[0]?.id;

            const visitToSave: PatientVisitModel = {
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
            await VisitRepository.create(visitToSave);
            return response;
        } catch (error) {
            loggerService.error(`VisitService: createAndStoreVisit, Failed to store visit locally: ${inspect(error)}`);
            throw error;
        }
    }
}
export default new VisitService();
