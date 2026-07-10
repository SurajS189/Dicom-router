/**
 * @file  labmat-order.validator.ts
 * @description Validates an incoming Labmat order using ajv (the router's JSON-Schema
 *              validation convention, see fhir-manager/.../ajv.setup.ts). ajv checks the
 *              structure against labmat-order.schema.json; we translate the first ajv error
 *              into the spec's LM error catalog so the response contract is unchanged.
 */

import Ajv, { ErrorObject } from 'ajv';
import { CONSTANT } from '../../utilities';
import { LabmatOrder } from '../../models-manager';
import labmatOrderSchema from './labmat-order.schema.json';

const { ERRORS } = CONSTANT.LABMAT;

export type LabmatValidationError = { code: string; message: string };
export type LabmatValidationResult = { isValid: boolean; error?: LabmatValidationError };

const ajv = new Ajv({ strict: false });
const validateSchema = ajv.compile(labmatOrderSchema);

/** Attach the offending field path to an error's base message. */
function withPath(base: LabmatValidationError, path?: string): LabmatValidationError {
    return { code: base.code, message: path ? `${base.message}: ${path}` : base.message };
}

/** Convert an ajv JSON-pointer instancePath (+ optional key) to dotted/bracket notation. */
function toFieldPath(instancePath: string, appended?: string): string {
    let path = '';
    for (const seg of instancePath.split('/').filter(Boolean)) {
        path += /^\d+$/.test(seg) ? `[${seg}]` : path ? `.${seg}` : seg;
    }
    if (appended) path = path ? `${path}.${appended}` : appended;
    return path;
}

function mapAjvError(err: ErrorObject): LabmatValidationError {
    const field = toFieldPath(err.instancePath);

    switch (err.keyword) {
    case 'required':
        return withPath(ERRORS.MISSING_FIELD, toFieldPath(err.instancePath, (err.params as { missingProperty: string }).missingProperty));
    case 'minLength':
        // a mandatory string was present but blank
        return withPath(ERRORS.MISSING_FIELD, field);
    case 'minItems':
        return withPath(ERRORS.NO_STUDIES);
    case 'type':
        return field === 'studies' ? withPath(ERRORS.NO_STUDIES) : withPath(ERRORS.MISSING_FIELD, field);
    case 'enum':
        if (field.endsWith('patientSex')) return withPath(ERRORS.INVALID_SEX, field);
        if (field.endsWith('procedureModality')) return withPath(ERRORS.INVALID_MODALITY, field);
        return withPath(ERRORS.MISSING_FIELD, field);
    case 'pattern':
        if (field.endsWith('studyInstanceUID')) return withPath(ERRORS.INVALID_STUDY_UID, field);
        return withPath(ERRORS.MISSING_FIELD, field);
    default:
        return withPath(ERRORS.MISSING_FIELD, field);
    }
}


export function validateLabmatOrder(order: LabmatOrder): LabmatValidationResult {
    if (validateSchema(order)) {
        return { isValid: true };
    }
    const firstError = validateSchema.errors?.[0];
    return { isValid: false, error: firstError ? mapAjvError(firstError) : withPath(ERRORS.MISSING_FIELD, 'body') };
}
