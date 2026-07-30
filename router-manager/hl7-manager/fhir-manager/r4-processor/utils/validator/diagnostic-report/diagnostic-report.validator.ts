/**
 * @file  diagnostic-report.validator.ts
 * @description To validate the fhir json for Diagnostic Report resource.
 * @author Quest-Global
 */

import { CONSTANT } from '../../../../../../utilities';
import { makeAjv } from '../../ajv.setup';
import fhirSchema from '../../../../fhir-schemas/fhir-r4.schema.json';

const jsonValidator = makeAjv();
jsonValidator.addSchema(fhirSchema as any, 'fhir.schema.json');

const rawValidator = jsonValidator.getSchema('fhir.schema.json#/definitions/DiagnosticReport');
if (!rawValidator) {
    throw new Error('Could not load Diagnostic Report validator from schema.');
}
const validateDiagnosticReport = rawValidator;

/**
 * To validate the fhir json for Diagnostic Report resource.
 * @param {any} diagnosticReport - Diagnostic Report resource in FHIR format.
 * @return {{ isValid: boolean; message: string }} - Validation result containing
 */
export function validateDiagnosticReportResource(diagnosticReport: any): {
    isValid: boolean;
    message: string;
} {
    if (diagnosticReport?.resourceType !== CONSTANT.FHIR.RESOURCE_TYPE.DIAGNOSTIC_REPORT) {
        return {
            isValid: false,
            message: `Validation failed: resourceType must be ${CONSTANT.FHIR.RESOURCE_TYPE.DIAGNOSTIC_REPORT}.`,
        };
    }

    const isValid = validateDiagnosticReport(diagnosticReport);
    if (isValid) {
        return {
            isValid: true,
            message: 'Diagnostic Report resource is valid.',
        };
    }

    const details = (validateDiagnosticReport.errors ?? []).map((error) => `${error.instancePath || '/'} ${error.message ?? 'invalid'}`.trim()).join('; ');

    return {
        isValid: false,
        message: details ? `Diagnostic Report resource is invalid: ${details}` : 'Diagnostic Report resource is invalid.',
    };
}
