/**
 * @file  create.serviceRequest.controller.ts
 * @description The controller file for creating a service request(orders).
 * @author Quest-Global  
 */

import { ServiceRequest } from "fhir/r4";
import { WorklistService } from '../../../../../databaseManager/services/index';
import { CONSTANT, loggerService } from "../../../../../utilities";
import { fileURLToPath } from 'url';
import { validateServiceRequestResource } from "../../utils/validator/serviceRequest/serviceRequest.validator";
import { fhirToModelServiceRequestCreation } from "../../utils/mapper/servicerequest/fhirToModel.serviceRequest.util";
const __filename = fileURLToPath(import.meta.url);
const logger = loggerService.createLogger(__filename);

const STATUS_CODE = CONSTANT.STATUS_CODE;

/**
 * creating service request and add data to worklist DB.
 *
 * @param {ServiceRequest} data - service request data.
 * @returns  - Add data to worklist DB and returns status.
 */
export async function createServiceRequest(data: ServiceRequest) {
    logger.info(`Fhir received dataon createServiceRequest: \n`, JSON.stringify(data));

    const validationResult = validateServiceRequestResource(data);
    if (!validationResult.isValid) {
        logger.error('FHIR service request validation failed:', validationResult.message);
        return { statusCode: STATUS_CODE.BAD_REQUEST, data: validationResult };
    }

    const response = fhirToModelServiceRequestCreation(data);
    const serviceRequest = await WorklistService.create(response, '*');
    logger.info(`\n Fhir parsed data: \n`, serviceRequest);
    return { statusCode: STATUS_CODE.SUCCESS, data: response };
}
