/**
 * @file  patient.validator.ts
 * @description To validate the fhir json for patient resource.
 * @author Quest-Global
 */

import { CONSTANT } from '../../../../../../utilities';
import { makeAjv } from '../../ajv.setup';
import fhirSchema from '../../../../fhir-schemas/fhir-r4.schema.json';

const jsonValidator = makeAjv();
jsonValidator.addSchema(fhirSchema as any, 'fhir.schema.json');

const rawValidator = jsonValidator.getSchema('fhir.schema.json#/definitions/Patient');
if (!rawValidator) {
    throw new Error('Could not load Patient validator from schema.');
}
const validatePatient = rawValidator;

/**
 * To validate the fhir json for patient resource.
 * @param {any} patient - Patient details in FHIR format.
 * @return - returns true or false and message according to the `patient` DB format.
 */
export function validatePatientResource(patient: any): {
    isValid: boolean;
    message: string;
} {
    if (patient?.resourceType !== CONSTANT.FHIR.RESOURCE_TYPE.PATIENT) {
        return {
            isValid: false,
            message: `Validation failed: resourceType must be ${CONSTANT.FHIR.RESOURCE_TYPE.PATIENT}.`,
        };
    }

    const isValid = validatePatient(patient);
    if (isValid) {
        return {
            isValid: true,
            message: 'Patient resource is valid.',
        };
    }

    const details = (validatePatient.errors ?? []).map((error) => `${error.instancePath || '/'} ${error.message ?? 'invalid'}`.trim()).join('; ');

    return {
        isValid: false,
        message: details ? `Patient resource is invalid: ${details}` : 'Patient resource is invalid.',
    };
}
