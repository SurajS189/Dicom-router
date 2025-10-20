
/**
 * @file [getHl7DateElement.ts]
 * @description To get the corresponding date element from HL7 message.
 * @author Quest-Global
 */

import { getHl7Element } from './getHl7Element';

/**
 * To get the corresponding date element from HL7 message.
 *
 * @param {Message} segment - HL7 message
 * @param {Message} path - Segment field position.
 * @returns - Returns date.
 */
export function getHl7DateElement(segment: any, path: string): Date | null {

    const date = getHl7Element(segment, path) ?? new Date().toLocaleDateString();;
    if (!/^\d{8}(\d{6})?$/.test(date)) return null;

    const yyyy = date.slice(0, 4);
    const MM = date.slice(4, 6);
    const dd = date.slice(6, 8);
    const HH = date.slice(8, 10) || '00';
    const mm = date.slice(10, 12) || '00';
    const ss = date.slice(12, 14) || '00';

    const iso = `${yyyy}-${MM}-${dd}T${HH}:${mm}:${ss}Z`;
    const formattedDate = new Date(iso);

    return isNaN(formattedDate.getTime()) ? null : formattedDate;
}
