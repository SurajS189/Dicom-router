/**
 * @file  create.serviceRequest.controller.ts
 * @description The controller file for creating a service request(orders).
 * @author Quest-Global  
 */

import { ServiceRequest } from "fhir/r4";
import { WorklistService } from '../../../../../databaseManager/services/index';
import { CONSTANT } from "../../../../../utilities";
import { validateServiceRequestResource } from "../../utils/validator/serviceRequest/serviceRequest.validator";
import { fhirToModelServiceRequestCreation } from "../../utils/mapper/servicerequest/fhirToModel.servicerequest.util";

const STATUS_CODE = CONSTANT.STATUS_CODE;

/**
 * creating service request and add data to worklist DB.
 *
 * @param {ServiceRequest} data - service request data.
 * @returns  - Add data to worklist DB and returns status.
 */
export async function createServiceRequest(data: ServiceRequest) {
    console.log(`Fhir received dataon createServiceRequest: \n`, JSON.stringify(data));

    const validationResult = validateServiceRequestResource(data);
    if (!validationResult.isValid) {
        console.error('FHIR service request validation failed:', validationResult.message);
        return { statusCode: STATUS_CODE.BAD_REQUEST, data: validationResult };
    }

    const response = fhirToModelServiceRequestCreation(data);
    const serviceRequest = await WorklistService.create(response, '*');
    console.log(`\n Fhir parsed data: \n`, serviceRequest);
    return { statusCode: STATUS_CODE.SUCCESS, data: response };
}
