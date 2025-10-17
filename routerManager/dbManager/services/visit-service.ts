/**
 * @file [visit-service.ts]
 * @description Handles business logic for visit creation
 */

import { PatientClient } from '../../apiManager';
import { VisitModel } from '../../modelsManager';
import { PatientRepository, VisitRepository } from '../repository';

class VisitService {
    async createAndStoreVisit(visitData: VisitModel): Promise<void> {
        console.log('VisitService.createAndStoreVisit called.');

        let innovxcare_id: string | undefined = undefined;
        const patient = await PatientRepository.getByExternalId(visitData?.patient?.id ?? '');
        if(visitData?.patient?.id) visitData.patient.id = patient?.innovxcare_id;

        try {
            const response = await PatientClient.createVisit(visitData);
            innovxcare_id = response.id;

            const visitToSave: VisitModel = {
                ...visitData,
                patientVisit: {
                    ...visitData.patientVisit,
                    innovxcareId: innovxcare_id,
                },
                patient: {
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
