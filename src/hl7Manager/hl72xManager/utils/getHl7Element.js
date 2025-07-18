/**
 * @file hl7Manager/utils/getHl7Element.js
 * @description To corresponding element from Hl7 message.
 * @author Quest-Global 
 */

export function getHl7Element(segment, path) {
    const val = segment?.get(path);
    return val && typeof (val).toString === 'function' ? (val).toString().trim() : '';
}
