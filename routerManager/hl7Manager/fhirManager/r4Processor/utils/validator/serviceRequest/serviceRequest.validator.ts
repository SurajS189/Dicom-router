/**
 * @file  serviceRequest.validator.ts
 * @description To validate the fhir json for service request resource.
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
  if (serviceRequest?.resourceType !== CONSTANT.FHIR.SERVICE_REQUEST_RESOURCE_TYPE) {
    return {
      isValid: false,
      message: `Validation failed: resourceType must be ${CONSTANT.FHIR.SERVICE_REQUEST_RESOURCE_TYPE}.`
    };
  }

  const isValid = validateServiceRequest(serviceRequest);
  return {
    isValid: Boolean(isValid),
    message: isValid
      ? 'Service Request resource is valid.'
      : 'Service Request resource is invalid.',
  };
}
