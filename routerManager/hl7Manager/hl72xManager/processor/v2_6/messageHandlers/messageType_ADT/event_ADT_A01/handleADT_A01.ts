/**
 * @file handleADT_A01.ts
 * @description Parses HL7 message object into a visit data object and creates visit in DB.
 * @author Quest-Global
 */

import { Message } from 'node-hl7-client';
import { parseADT_A01 } from './parseADT_A01';
import { CONSTANT } from '../../../../../../../utilities';
import { getHl7Element } from '../../../../../utils';
import { handleADT_A04 } from '../event_ADT_A04/handleADT_A04';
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
    let visitData;
    if (getHl7Element(message, PATIENT.ID)) {
        visitData = parseADT_A01(message);
    } else {
        const patientData = await handleADT_A04(message);
        const patient = Array.isArray(patientData) ? patientData[0] : patientData;
        visitData = parseADT_A01(message, patient.patient_id);
    }

    const visit = await VisitService.createAndStoreVisit(visitData);
    return visit;
}


