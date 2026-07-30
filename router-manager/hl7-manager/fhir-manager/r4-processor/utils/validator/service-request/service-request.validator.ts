/**
 * @file  service-request.validator.ts
 * @description To validate the fhir json for service request resource.
 * @author Quest-Global
 */

import { CONSTANT } from '../../../../../../utilities';
import { makeAjv } from '../../ajv.setup';
import fhirSchema from '../../../../fhir-schemas/fhir-r4.schema.json';

const jsonValidator = makeAjv();
jsonValidator.addSchema(fhirSchema as any, 'fhir.schema.json');

const rawValidator = jsonValidator.getSchema('fhir.schema.json#/definitions/ServiceRequest');
if (!rawValidator) {
    throw new Error('Could not load service request validator from schema.');
}
const validateServiceRequest = rawValidator;

/**
 * To validate the fhir json for service request resource.
 * @param {any} serviceRequest - Service request resource in FHIR format.
 * @return - returns true or false and message according to the DB format.
 */
export function validateServiceRequestResource(serviceRequest: any): {
    isValid: boolean;
    message: string;
} {
    if (serviceRequest?.resourceType !== CONSTANT.FHIR.RESOURCE_TYPE.SERVICE_REQUEST) {
        return {
            isValid: false,
            message: `Validation failed: resourceType must be ${CONSTANT.FHIR.RESOURCE_TYPE.SERVICE_REQUEST}.`,
        };
    }

    const isValid = validateServiceRequest(serviceRequest);
    if (isValid) {
        return {
            isValid: true,
            message: 'Service Request resource is valid.',
        };
    }

    const details = (validateServiceRequest.errors ?? []).map((error) => `${error.instancePath || '/'} ${error.message ?? 'invalid'}`.trim()).join('; ');

    return {
        isValid: false,
        message: details ? `Service Request resource is invalid: ${details}` : 'Service Request resource is invalid.',
    };
}
