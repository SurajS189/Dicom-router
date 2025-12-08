/**
 * @file  create.visit.controller.ts
 * @description The controller file for creating a visit.
 * @author Quest-Global
 */

import { Encounter } from 'fhir/r4';
import { CONSTANT, loggerService } from '../../../../../utilities';
import { validateVisitResource } from '../../utils/validator/visit/visit.validator';
import { fhirToModelVisitCreation } from '../../utils/mapper/visit/fhirToModel.visit.util';
import { VisitService } from '../../../../../dbManager/services';
import { inspect } from 'util';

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
        const validationResult = validateVisitResource(data);
        if (!validationResult.isValid) {
            loggerService.error(`FHIR visit validation failed: ${inspect(validationResult.message)}`);
            return { statusCode: STATUS_CODE.BAD_REQUEST, data: validationResult };
        }

        const response = fhirToModelVisitCreation(data);

        const visit = await VisitService.createAndStoreVisit(response);
        return { statusCode: STATUS_CODE.SUCCESS, data: visit };
    } catch (error) {
        loggerService.error(`FHIR R4: createVisit error: ${inspect(error)}`);
        throw error;
    }

}
