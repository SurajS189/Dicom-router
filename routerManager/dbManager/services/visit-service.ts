/**
 * @file [visit-service.ts]
 * @description Handles business logic for visit creation
 */

import { PatientClient } from '../../apiManager';
import { VisitModel } from '../../hl7Manager/types/create.visit.model';
import visitRepository from '../repository/visit-repository';

class VisitService {
    async createAndStoreVisit(visitData: VisitModel): Promise<void> {
        console.log('VisitService.createAndStoreVisit called.');

        let innovxcare_id: string | undefined = undefined;

        try {
            const response = await PatientClient.createVisit(visitData);
            innovxcare_id = response.id;

            const visitToSave: VisitModel = {
                ...visitData,
                patientVisit: {
                    ...visitData.patientVisit,
                    innovxcareId: innovxcare_id,
                },
            };
            await visitRepository.insert(visitToSave);
            return response;
        } catch (err) {
            console.error('VisitService: createAndStoreVisit, Failed to store visit locally:', err);
            throw err;
        }
    }
}
export default new VisitService();
