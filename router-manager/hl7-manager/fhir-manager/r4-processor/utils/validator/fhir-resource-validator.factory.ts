/**
 * @file fhir-resource-validator.factory.ts
 * @description Factory to create reusable FHIR resource validators using a single cached AJV instance.
 * @author Quest-Global
 */

import { makeAjv } from '../ajv.setup';
import fhirSchema from '../../../fhir-schemas/fhir-r4.schema.json';
import { ValidatorConfig } from '../../../../../models-manager/fhir-queue.model';

const jsonValidator = makeAjv();
jsonValidator.addSchema(fhirSchema as any, 'fhir.schema.json');

export function createFhirResourceValidator(config: ValidatorConfig) {
    const rawValidator = jsonValidator.getSchema(`fhir.schema.json#/definitions/${config.resourceType}`);

    if (!rawValidator) {
        throw new Error(`Could not load FHIR ${config.label} validator from schema.`);
    }

    return function validateResource(resource: any): { isValid: boolean; message: string } {
        if (resource?.resourceType !== config.resourceType) {
            return {
                isValid: false,
                message: `FHIR Validation failed: resourceType must be ${config.resourceType}.`,
            };
        }

        const isValid = rawValidator(resource);
        if (isValid) {
            return {
                isValid: true,
                message: `FHIR ${config.label} resource is valid.`,
            };
        }

        const details = (rawValidator.errors ?? []).map((error) => `${error.instancePath || '/'} ${error.message ?? 'invalid'}`.trim()).join('; ');

        return {
            isValid: false,
            message: details ? `FHIR ${config.label} resource is invalid: ${details}` : `FHIR ${config.label} resource is invalid.`,
        };
    };
}
