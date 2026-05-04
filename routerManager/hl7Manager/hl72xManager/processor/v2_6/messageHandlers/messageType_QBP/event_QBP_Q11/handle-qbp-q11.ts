/**
 * @file handle-qbp-q11.ts
 * @description Parses HL7 message object into a patient data.
 * @author Quest-Global
 */

import { Message } from 'node-hl7-client';
import { parseQBP_Q11 } from './parse-qbp-q11';

/**
 * Parses QBP^Q11 message object  into a patient data.
 *
 * @param {Message} message - The patient data to insert.
 * @returns - Returns patient data.
 */
export async function handleQBP_Q11(message: Message) {
    return parseQBP_Q11(message);
}

