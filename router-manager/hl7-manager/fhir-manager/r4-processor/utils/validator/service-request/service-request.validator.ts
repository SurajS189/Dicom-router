/**
 * @file  service-request.validator.ts
 * @description To validate the fhir json for ServiceRequest resource.
 * @author Quest-Global
 */

import { CONSTANT } from '../../../../../../utilities';
import { createFhirResourceValidator } from '../fhir-resource-validator.factory';

export const validateServiceRequestResource = createFhirResourceValidator({
    resourceType: CONSTANT.FHIR.RESOURCE_TYPE.SERVICE_REQUEST,
    label: 'Service Request',
});
