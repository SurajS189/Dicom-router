/**
 * @file handle-qry-r02.ts
 * @description Parses HL7 message object into a patient data.
 * @author Quest-Global
 */

import { Message } from 'node-hl7-client';
import { parseQRY_R02 } from './parse-qry-r02';

/**
 * Parses QRY^R02 message object into a patient data.
 *
 * @param {Message} message - The patient data to insert.
 * @returns - Returns patient data.
 */
export async function handleQRY_R02(message: Message) {
    return parseQRY_R02(message);
}
