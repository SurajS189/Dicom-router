/**
 * @file  patient.validator.ts
 * @description To validate the fhir json for patient resource.
 * @author Quest-Global  
 */

import Ajv from 'ajv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { CONSTANT } from '../../../../../../utilities';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const metaSchema = JSON.parse(
  fs.readFileSync(
    path.resolve(__dirname, '../../../../../../../node_modules/ajv/dist/refs/json-schema-draft-06.json'),
    'utf-8'
  )
);

const fhirSchema = JSON.parse(
  fs.readFileSync(
    path.resolve(__dirname, '../../../../fhirschemas/fhir-r4.schema.json'),
    'utf-8'
  )
);

const jsonValidator = new Ajv({ strict: false });
jsonValidator.addMetaSchema(metaSchema);
jsonValidator.addSchema(fhirSchema, 'fhir.schema.json');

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
  if (patient?.resourceType !== CONSTANT.FHIR.PATIENT_RESOURCE_TYPE) {
    return {
      isValid: false,
      message: `Validation failed: resourceType must be ${CONSTANT.FHIR.PATIENT_RESOURCE_TYPE}.`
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
