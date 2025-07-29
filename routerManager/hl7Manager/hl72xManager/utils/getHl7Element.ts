/**
 * @file getHl7Element.ts
 * @description To get the corresponding element from HL7 message.
 * @author Quest-Global 
 */

import { CONSTANT } from "../../../utilities";

export function getHl7Element(segment: any, path: string): string {
    const val = segment?.get(path);
    return val && typeof val.toString === CONSTANT.TYPEOF_FUNCTION ? val.toString().trim() : '';
}
