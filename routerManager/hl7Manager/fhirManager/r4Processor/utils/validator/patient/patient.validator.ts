/**
 * @file  patient.validator.ts
 * @description To validate the fhir json for patient resource.
 * @author Quest-Global
 */

import { CONSTANT } from '../../../../../../utilities';
import { makeAjv } from '../../ajv.setup';
import fhirSchema from '../../../../fhirschemas/fhir-r4.schema.json';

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
    if (patient?.resourceType !== CONSTANT.FHIR.PATIENT_REGISTERATION.RESOURCE_TYPE) {
        return {
            isValid: false,
            message: `Validation failed: resourceType must be ${CONSTANT.FHIR.PATIENT_REGISTERATION.RESOURCE_TYPE}.`
        };
    }

    const isValid = validatePatient(patient);
    return {
        isValid: Boolean(isValid),
        message: isValid
            ? 'Patient resource is valid.'
            : 'Patient resource is invalid.',
    };
}
