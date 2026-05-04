/**
 * @file handle-adt-a04.ts
 * @description Parses HL7 message object into a patient data object and creates patient in DB.
 * @author Quest-Global
 */

import { Message } from 'node-hl7-client';
import { parseADT_A04 } from './parse-adt-a04';
import { PatientService } from '../../../../../../../db-manager/services';

/**
 * Parses HL7 message object into a patient data object and creates patient in DB.
 *
 * @param {Message} message - HL7 ADT_A04 message.
 * @returns - Returns patient data.
 */
export async function handleADT_A04(message: Message) {
    const patientData = parseADT_A04(message);
    const patient = await PatientService.createAndStorePatient(patientData);
    return patient;
}

