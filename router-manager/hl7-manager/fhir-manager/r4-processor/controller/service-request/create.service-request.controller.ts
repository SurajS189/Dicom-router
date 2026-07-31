/**
 * @file  create.service-request.controller.ts
 * @description The controller file for creating a service request(orders).
 * @author Quest-Global
 */

import { ServiceRequest } from 'fhir/r4';
import { CONSTANT, loggerService } from '../../../../../utilities';
import { fhirToModelServiceRequestCreation } from '../../utils/mapper/service-request/fhir-to-model.service-request.util';
import { WorklistService } from '../../../../../db-manager/services';
import { inspect } from 'util';
import { FHIRQueuePayload } from '../../../../../models-manager/fhir-queue.model';
import FHIRMessageQueue from '../../../worker/fhir-message-queue';
import { createFhirResourceValidator } from '../../utils/validator/fhir-resource-validator.factory';

const { STATUS_CODE } = CONSTANT;

/**
 * creating service request and add data to worklist DB.
 *
 * @param {ServiceRequest} data - service request data.
 * @returns  - Add data to worklist DB and returns status.
 */
export async function createServiceRequest(data: ServiceRequest) {

    try {
        loggerService.info('FHIR R4: createServiceRequest called');
        const payload: FHIRQueuePayload = {
            resourceType: CONSTANT.FHIR.RESOURCE_TYPE.SERVICE_REQUEST, // Ensure this constant exists
            resourceData: data,
            timestamp: new Date().toISOString(),
            version: CONSTANT.FHIR.VERSIONS.R4,
        };

        await FHIRMessageQueue.enqueue(JSON.stringify(payload));
        return { statusCode: STATUS_CODE.ACCEPT, data: null };
    } catch (error) {
        loggerService.error(`FHIR R4: createServiceRequest error: ${inspect(error)}`);
        throw error;
    }

}

export async function processServiceRequest(data: ServiceRequest) {
    try {
        const validateServiceRequestResource = createFhirResourceValidator({
            resourceType: CONSTANT.FHIR.RESOURCE_TYPE.SERVICE_REQUEST,
            label: CONSTANT.FHIR.RESOURCE_TYPE.SERVICE_REQUEST_LABEL,
        });
        const validationResult = validateServiceRequestResource(data);
        if (!validationResult.isValid) {
            loggerService.error(`FHIR ServiceRequest R4 validation failed: ${inspect(validationResult.message)}`);
            return { result: validationResult };
        }
        const response = fhirToModelServiceRequestCreation(data);
        const serviceRequest = await WorklistService.createAndStoreServiceRequest(response);
        return serviceRequest;
    } catch (error) {
        loggerService.error(`FHIR R4: processServiceRequest error: ${inspect(error)}`);
        throw error;
    }
}
