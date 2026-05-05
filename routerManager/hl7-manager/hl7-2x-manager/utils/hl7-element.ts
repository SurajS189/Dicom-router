/**
 * @file getHl7Element.ts
 * @description To get the corresponding element from HL7 message.
 * @author Quest-Global
 */

import { CONSTANT } from '../../../utilities';

/**
 * To get the corresponding element value from HL7 message.
 *
 * @param {Message} segment - HL7 message
 * @param {Message} path - Segment field position.
 * @returns - Returns data for the corresponding field position.
 */
export function getHl7Element(segment: any, path: string): string| undefined {
    const val = segment?.get(path);
    if (val && typeof val.toString === CONSTANT.TYPEOF_FUNCTION) {
        const str = val.toString().trim();
        return str !== '' ? str : undefined;
    }

    return undefined;
}
