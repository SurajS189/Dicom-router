/**
 * @file  visit.validator.ts
 * @description To validate the fhir json for visit resource.
 * @author Quest-Global
 */

import { CONSTANT } from '../../../../../../utilities';
import { makeAjv } from '../../ajv.setup';
import fhirSchema from '../../../../fhir-schemas/fhir-r4.schema.json';


const jsonValidator = makeAjv();
jsonValidator.addSchema(fhirSchema as any, 'fhir.schema.json');

const rawValidator = jsonValidator.getSchema('fhir.schema.json#/definitions/Encounter');
if (!rawValidator) {
    throw new Error('Could not load visit validator from schema.');
}
const validateVisit = rawValidator;

/**
 * To validate the fhir json for visit resource.
 * @param {any} visit - Visit resource in FHIR format.
 * @return - returns true or false and message according to the `visit` format.
 */
export function validateVisitResource(visit: any): {
  isValid: boolean;
  message: string;
} {
    if (visit?.resourceType !== CONSTANT.FHIR.RESOURCE_TYPE.ENCOUNTER) {
        return {
            isValid: false,
            message: `Validation failed: resourceType must be ${CONSTANT.FHIR.RESOURCE_TYPE.ENCOUNTER}.`
        };
    }

    const isValid = validateVisit(visit);
    return {
        isValid: Boolean(isValid),
        message: isValid
            ? 'Visit resource is valid.'
            : 'Visit resource is invalid.',
    };
}
