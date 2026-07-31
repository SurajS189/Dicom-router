/**
 * @file  patient.validator.ts
 * @description To validate the fhir json for Patient resource.
 * @author Quest-Global
 */

import { CONSTANT } from '../../../../../../utilities';
import { createFhirResourceValidator } from '../fhir-resource-validator.factory';

export const validatePatientResource = createFhirResourceValidator({
    resourceType: CONSTANT.FHIR.RESOURCE_TYPE.PATIENT,
    label: 'Patient',
});
