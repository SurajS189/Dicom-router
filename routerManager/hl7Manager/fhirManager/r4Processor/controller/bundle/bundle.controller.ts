/**
 * @file bundle.controller.ts
 * @description The controller file for creating a bundle of data.
 * @author Quest-Global
 */

import { CONSTANT } from '../../../../../utilities';
import { WorklistService } from '../../../../../dbManager/services';
import { Bundle } from 'fhir/r4';
import { validateBundleRequestResource } from '../../utils/validator/bundle/bundle.validator';
import { fhirToModelBundleCreation } from '../../utils/mapper/bundle/fhirToModel.bundle.util';

const { STATUS_CODE } = CONSTANT;

/**
 * creating bundle and add data to worklist DB.
 *
 * @param {Bundle} data - bundle data.
 * @returns  - Add data to worklist DB and returns status.
 */
export async function createBundle(data: Bundle) {

    try {
        console.log('FHIR R4: createBundle called');
        const validationResult = validateBundleRequestResource(data);
        if (!validationResult.isValid) {
            console.error('FHIR bundle request validation failed:', validationResult.message);
            return { statusCode: STATUS_CODE.BAD_REQUEST, data: validationResult };
        }

        const response = fhirToModelBundleCreation(data);
        const serviceRequest = await WorklistService.createAndStoreServiceRequest(response);
        return { statusCode: STATUS_CODE.SUCCESS, data: serviceRequest };
    } catch (error) {
        console.error('FHIR R4: createBundle error', error);
        throw error;
    }

}
