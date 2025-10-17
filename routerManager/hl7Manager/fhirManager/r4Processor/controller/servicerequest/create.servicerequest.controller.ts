/**
 * @file  create.serviceRequest.controller.ts
 * @description The controller file for creating a service request(orders).
 * @author Quest-Global
 */

import { ServiceRequest } from 'fhir/r4';
import { CONSTANT } from '../../../../../utilities';
import { validateServiceRequestResource } from '../../utils/validator/serviceRequest/serviceRequest.validator';
import { fhirToModelServiceRequestCreation } from '../../utils/mapper/servicerequest/fhirToModel.servicerequest.util';
import { WorklistClient } from '../../../../../apiManager';
import { WorklistService } from '../../../../../dbManager/services';

const { STATUS_CODE } = CONSTANT;

/**
 * creating service request and add data to worklist DB.
 *
 * @param {ServiceRequest} data - service request data.
 * @returns  - Add data to worklist DB and returns status.
 */
export async function createServiceRequest(data: ServiceRequest) {

    try {
        console.log('FHIR R4: createServiceRequest called');
        const validationResult = validateServiceRequestResource(data);
        if (!validationResult.isValid) {
            console.error('FHIR service request validation failed:', validationResult.message);
            return { statusCode: STATUS_CODE.BAD_REQUEST, data: validationResult };
        }

        const response = fhirToModelServiceRequestCreation(data);
        const serviceRequest = await WorklistService.createAndStoreServiceRequest(response);
        return { statusCode: STATUS_CODE.SUCCESS, data: serviceRequest };
    } catch (error) {
        console.error('FHIR R4: createServiceRequest error', error);
        throw error;
    }

}
