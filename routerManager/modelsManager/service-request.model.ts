/**
 * @file  service-request.model.ts
 * @description Basic sample model file for service request.
 * @author Quest-Global
 */

import { PatientModel } from './patient.model';
import { WorklistModel } from './worklist.model';

export type ServiceRequestModel = {
    worklist?: WorklistModel,
    patient?: PatientModel,
    exam?: {
        visitId?: string;
        worklistId?: string;
        id?: string;
    }
}
