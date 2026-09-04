/**
 * @file bundle.controller.ts
 * @description The controller file for creating a bundle of data.
 * @author Quest-Global
 */

import { CONSTANT, loggerService } from '../../../../../utilities';
import { WorklistService } from '../../../../../db-manager/services';
import { Bundle } from 'fhir/r4';
import { fhirToModelBundleCreation } from '../../utils/mapper/bundle/fhir-to-model.bundle.util';
import { inspect } from 'util';
import FHIRMessageQueue from '../../../worker/fhir-message-queue';
import { FHIRQueuePayload } from '../../../../../models-manager/fhir-queue.model';
import { createFhirResourceValidator } from '../../utils/validator/fhir-resource-validator.factory';

const { STATUS_CODE } = CONSTANT;

/**
 * creating bundle and add data to worklist DB.
 *
 * @param {Bundle} data - bundle data.
 * @returns  - Add data to worklist DB and returns status.
 */
export async function createBundle(data: Bundle) {
    try {
        loggerService.info('FHIR R4: createBundle called');
        const payload: FHIRQueuePayload = {
            resourceType: CONSTANT.FHIR.RESOURCE_TYPE.BUNDLE,
            resourceData: data,
            timestamp: new Date().toISOString(),
            version: CONSTANT.FHIR.VERSIONS.R4,
        };

        await FHIRMessageQueue.enqueue(JSON.stringify(payload));
        return { statusCode: STATUS_CODE.ACCEPT, data: null };
    } catch (error) {
        loggerService.error(`FHIR R4: createBundle error: ${inspect(error)}`);
        throw error;
    }
}

export async function processBundle(data: Bundle) {
    try {
        const validateBundleRequestResource = createFhirResourceValidator({
            resourceType: CONSTANT.FHIR.RESOURCE_TYPE.BUNDLE,
            label: CONSTANT.FHIR.RESOURCE_TYPE.BUNDLE,
        });
        const validationResult = validateBundleRequestResource(data);
        if (!validationResult.isValid) {
            loggerService.error(`FHIR Bundle R4 request validation failed: ${inspect(validationResult.message)}`);
            return { result: validationResult };
        }
        const response = fhirToModelBundleCreation(data);
        const serviceRequest = await WorklistService.createAndStoreServiceRequest(response);
        return serviceRequest;
    } catch (error) {
        loggerService.error(`FHIR R4: processBundle error: ${inspect(error)}`);
        throw error;
    }
}
