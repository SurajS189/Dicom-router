/**
 * @file  [ajv.setup.ts]
 * @description Initializes and configures AJV (Another JSON Schema Validator) instance with draft-06 meta schema support.
 * @author Quest-Global
 * @notes    Compatible with AJV v8. Adjust import for other versions as needed.
 */

import Ajv from 'ajv';
import draft06 from 'ajv/dist/refs/json-schema-draft-06.json';

export function makeAjv() {
    const ajv = new Ajv({ strict: false, allErrors: true });
    ajv.addMetaSchema(draft06 as any);
    return ajv;
}
