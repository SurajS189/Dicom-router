/**
 * @file handle-adt-a01.ts
 * @description Parses HL7 message object into a visit data object and creates visit in DB.
 * @author Quest-Global
 */

import { Message } from 'node-hl7-client';
import { parseADT_A01 } from './parse-adt-a01';
import { VisitService } from '../../../../../../../db-manager/services';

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


