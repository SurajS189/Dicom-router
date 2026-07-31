/**
 * @file  diagnostic-report.validator.ts
 * @description To validate the fhir json for Diagnostic Report resource.
 * @author Quest-Global
 */

import { CONSTANT } from '../../../../../../utilities';
import { createFhirResourceValidator } from '../fhir-resource-validator.factory';

export const validateDiagnosticReportResource = createFhirResourceValidator({
    resourceType: CONSTANT.FHIR.RESOURCE_TYPE.DIAGNOSTIC_REPORT,
    label: 'Diagnostic Report',
});
