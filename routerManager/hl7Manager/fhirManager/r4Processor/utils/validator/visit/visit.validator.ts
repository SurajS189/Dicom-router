/**
 * @file  visit.validator.ts
 * @description To validate the fhir json for visit resource.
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
  if (visit?.resourceType !== CONSTANT.FHIR.VISIT_RESOURCE_TYPE) {
    return {
      isValid: false,
      message: `Validation failed: resourceType must be ${CONSTANT.FHIR.VISIT_RESOURCE_TYPE}.`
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
