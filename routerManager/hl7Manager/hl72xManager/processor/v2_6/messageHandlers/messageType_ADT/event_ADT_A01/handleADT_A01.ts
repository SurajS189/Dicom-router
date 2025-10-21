/**
 * @file handleADT_A01.ts
 * @description Parses HL7 message object into a visit data object and creates visit in DB.
 * @author Quest-Global
 */

import { Message } from 'node-hl7-client';
import { parseADT_A01 } from './parseADT_A01';
import { CONSTANT } from '../../../../../../../utilities';
import { VisitService } from '../../../../../../../dbManager/services';

const PATIENT = CONSTANT.HL7.V2_6.REGISTER_PATIENT;

/**
 * Inserts a new patient visit record into the database.
 *
 * @param {Message} message - The patient visit data to insert. Must match
 *                            the schema of the `patient_visit` table.
 * @returns - Returns visit data.
 */
export async function handleADT_A01(message: Message) {
    const visitData = parseADT_A01(message);

    const visit = await VisitService.createAndStoreVisit(visitData);
    return visit;
}


