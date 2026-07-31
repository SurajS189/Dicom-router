/**
 * @file  bundle.validator.ts
 * @description To validate the fhir json for Bundle resource.
 * @author Quest-Global
 */

import { CONSTANT } from '../../../../../../utilities';
import { createFhirResourceValidator } from '../fhir-resource-validator.factory';

export const validateBundleRequestResource = createFhirResourceValidator({
    resourceType: CONSTANT.FHIR.RESOURCE_TYPE.BUNDLE,
    label: 'Bundle',
});
