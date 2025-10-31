/**
 * @file  service-request.model.ts
 * @description Basic sample model file for service request.
 * @author Quest-Global
 */

import { PatientModel } from './patient.model';
import { VisitModel } from './visit.model';
import { WorklistModel } from './worklist.model';

export type ServiceRequestModel = {
    patient?: PatientModel
    visit?: VisitModel
    worklist?: WorklistModel,
    exam?: {
        visitId?: string;
        worklistId?: string;
        id?: string;
    }
}
