/**
 * @file handle-adt-a11.ts
 * @description Parses HL7 message object and cancels an existing visit in DB.
 * @author Quest-Global
 */

import { Message } from 'node-hl7-client';
import { parseADT_A11 } from './parse-adt-a11';
import { VisitService } from '../../../../../../../db-manager/services';

/**
 * Parses HL7 message object and cancels a visit in DB.
 *
 * @param {Message} message - HL7 ADT^A11 message.
 * @returns - Returns visitId.
 */
export async function handleADT_A11(message: Message) {
    const response = parseADT_A11(message);
    const result = await VisitService.cancelVisit(response);
    return result;
}
