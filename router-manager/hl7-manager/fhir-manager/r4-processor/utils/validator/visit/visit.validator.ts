/**
 * @file  visit.validator.ts
 * @description To validate the fhir json for Encounter resource (Visit).
 * @author Quest-Global
 */

import { CONSTANT } from '../../../../../../utilities';
import { createFhirResourceValidator } from '../fhir-resource-validator.factory';

export const validateVisitResource = createFhirResourceValidator({
    resourceType: CONSTANT.FHIR.RESOURCE_TYPE.ENCOUNTER,
    label: 'Encounter',
});
