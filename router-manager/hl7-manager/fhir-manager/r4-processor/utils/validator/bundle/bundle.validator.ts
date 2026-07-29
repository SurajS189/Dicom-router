/**
 * @file  bundle.validator.ts
 * @description To validate the fhir json for Bundle request resource.
 * @author Quest-Global
 */

import { CONSTANT } from '../../../../../../utilities';
import { makeAjv } from '../../ajv.setup';
import fhirSchema from '../../../../fhir-schemas/fhir-r4.schema.json';

const jsonValidator = makeAjv();
jsonValidator.addSchema(fhirSchema as any, 'fhir.schema.json');

const rawValidator = jsonValidator.getSchema('fhir.schema.json#/definitions/Bundle');
if (!rawValidator) {
    throw new Error('Could not load bundle validator from schema.');
}
const validateBundle = rawValidator;

/**
 * To validate the fhir json for bundle resource.
 * @param {any} bundleRequest - Bundle request resource in FHIR format.
 * @return - returns true or false and message according to the DB format.
 */
export function validateBundleRequestResource(bundleRequest: any): {
    isValid: boolean;
    message: string;
} {
    if (bundleRequest?.resourceType !== CONSTANT.FHIR.RESOURCE_TYPE.BUNDLE) {
        return {
            isValid: false,
            message: `Validation failed: resourceType must be ${CONSTANT.FHIR.RESOURCE_TYPE.BUNDLE}.`,
        };
    }

    const isValid = validateBundle(bundleRequest);
    if (isValid) {
        return {
            isValid: true,
            message: 'Bundle Request resource is valid.',
        };
    }

    const details = (validateBundle.errors ?? []).map((error) => `${error.instancePath || '/'} ${error.message ?? 'invalid'}`.trim()).join('; ');

    return {
        isValid: false,
        message: details ? `Bundle Request resource is invalid: ${details}` : 'Bundle Request resource is invalid.',
    };
}
