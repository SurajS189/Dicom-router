/**
 * @file  service-request.model.ts
 * @description Basic sample model file for service request.
 * @author Quest-Global
 */

import { WorklistModel } from "./worklist.model";

export type ServiceRequestModel = {
    worklist?: WorklistModel,
    exam?: {
        visitId?: string;
        worklistId?: string;
        id?: string;
    }
}
