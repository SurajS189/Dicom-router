/**
 * @file  create.visit.controller.ts
 * @description The controller file for creating a visit.
 * @author Quest-Global
 */

import { Encounter } from 'fhir/r4';
import { CONSTANT, loggerService } from '../../../../../utilities';
import { fhirToModelVisitCreation } from '../../utils/mapper/visit/fhir-to-model.visit.util';
import { VisitService } from '../../../../../db-manager/services';
import { inspect } from 'util';
import { FHIRQueuePayload } from '../../../../../models-manager/fhir-queue.model';
import FHIRMessageQueue from '../../../worker/fhir-message-queue';
import { createFhirResourceValidator } from '../../utils/validator/fhir-resource-validator.factory';

const { STATUS_CODE } = CONSTANT;

/**
 * This function adds new visit in 'patient visit' DB.
 *
 * @param {Encounter} data - Data.
 * @returns - Creates a visit in patient visit DB and returns status.
 */
export async function createVisit(data: Encounter) {

    try {
        loggerService.info('FHIR R4: createVisit called');
        const payload: FHIRQueuePayload = {
            resourceType: CONSTANT.FHIR.RESOURCE_TYPE.ENCOUNTER,
            resourceData: data,
            timestamp: new Date().toISOString(),
            version: CONSTANT.FHIR.VERSIONS.R4,
        };

        await FHIRMessageQueue.enqueue(JSON.stringify(payload));
        return { statusCode: STATUS_CODE.ACCEPT, data: null };
    } catch (error) {
        loggerService.error(`FHIR R4: createVisit error: ${inspect(error)}`);
        throw error;
    }

}

export async function processVisit(data: Encounter) {
    try {
        loggerService.info('FHIR R4: processVisit worker started');
        const validateVisitResource = createFhirResourceValidator({
            resourceType: CONSTANT.FHIR.RESOURCE_TYPE.ENCOUNTER,
            label: CONSTANT.FHIR.RESOURCE_TYPE.ENCOUNTER,
        });
        const validationResult = validateVisitResource(data);
        if (!validationResult.isValid) {
            loggerService.error(`FHIR Visit R4 validation failed: ${inspect(validationResult.message)}`);
            return { result: validationResult };
        }
        const response = fhirToModelVisitCreation(data);
        const visit = await VisitService.createAndStoreVisit(response);
        return visit;
    } catch (error) {
        loggerService.error(`FHIR R4: processVisit error: ${inspect(error)}`);
        throw error;
    }
}
