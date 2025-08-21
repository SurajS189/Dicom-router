/**
 * @file  create.visit.controller.ts
 * @description The controller file for creating a visit.
 * @author Quest-Global  
 */

import { Encounter } from "fhir/r4";
import { PatientVisitService } from '../../../../../databaseManager/services/index';
import { CONSTANT, loggerService } from "../../../../../utilities";
import { validateVisitResource } from "../../utils/validator/visit/visit.validator";
import { fhirToModelVisitCreation } from "../../utils/mapper/visit/fhirToModel.visit.util";
import { fileURLToPath } from 'url';
const __filename = fileURLToPath(import.meta.url);
const logger = loggerService.createLogger(__filename);

const STATUS_CODE = CONSTANT.STATUS_CODE;

/**
 * This function adds new visit in 'patient visit' DB.
 *
 * @param {Encounter} data - Data.
 * @returns - Creates a visit in patient visit DB and returns status.
 */
export async function createVisit(data: Encounter) {
    logger.info(`Fhir received data: \n`, JSON.stringify(data));

    const validationResult = validateVisitResource(data);
    if (!validationResult.isValid) {
        logger.error('FHIR visit validation failed:', validationResult.message);
        return { statusCode: STATUS_CODE.BAD_REQUEST, data: validationResult };
    }

    const response = fhirToModelVisitCreation(data);
    const visit = await PatientVisitService.create(response, '*');
    logger.info(`\n Fhir parsed data: \n`, visit);
    return { statusCode: STATUS_CODE.SUCCESS, data: response };
}