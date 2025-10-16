/**
 * @file  create.visit.controller.ts
 * @description The controller file for creating a visit.
 * @author Quest-Global
 */

import { Encounter } from 'fhir/r4';
import { CONSTANT } from '../../../../../utilities';
import { validateVisitResource } from '../../utils/validator/visit/visit.validator';
import { fhirToModelVisitCreation } from '../../utils/mapper/visit/fhirToModel.visit.util';
import { VisitService } from '../../../../../dbManager/services';

const { STATUS_CODE } = CONSTANT;

/**
 * This function adds new visit in 'patient visit' DB.
 *
 * @param {Encounter} data - Data.
 * @returns - Creates a visit in patient visit DB and returns status.
 */
export async function createVisit(data: Encounter) {

    try {
        console.log('FHIR R4: createVisit called');
        const validationResult = validateVisitResource(data);
        if (!validationResult.isValid) {
            console.error('FHIR visit validation failed:', validationResult.message);
            return { statusCode: STATUS_CODE.BAD_REQUEST, data: validationResult };
        }

        const response = fhirToModelVisitCreation(data);

        const visit = await VisitService.createAndStoreVisit(response);
        return { statusCode: STATUS_CODE.SUCCESS, data: visit };
    } catch (error) {
        console.error('FHIR R4: createVisit error', error);
        throw error;
    }

}
