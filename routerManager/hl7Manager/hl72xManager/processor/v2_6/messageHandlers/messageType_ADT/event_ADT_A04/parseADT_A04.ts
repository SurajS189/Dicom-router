/**
 * @file parseADT_A04.ts
 * @description Parses HL7 ADT^A04 message and extracts patient data object.
 * @author Quest-Global
 */

import { PatientModel } from '../../../../../../../modelsManager';
import { calculateAgeFromDOB, CONSTANT, normalizeGender } from '../../../../../../../utilities';
import { getHl7Element } from '../../../../../utils';
import { Message } from 'node-hl7-client';

const PATIENT = CONSTANT.HL7.V2_6.REGISTER_PATIENT;

/**
 * Parses HL7 ADT^A04 message and extracts patient data object.
 *
 * @param {Message} message - HL7 ADT^A04 message.
 * @returns - Returns patient data.
 */
export function parseADT_A04(message: Message): PatientModel {
    return {
        name: `${getHl7Element(message, PATIENT.FIRST_NAME)} ${getHl7Element(message, PATIENT.MIDDLE_NAME)} ${getHl7Element(message, PATIENT.LAST_NAME)}`.trim(),
        email: getHl7Element(message, PATIENT.EMAIL),
        address: getHl7Element(message, PATIENT.ADDRESS),
        phone: getHl7Element(message, PATIENT.PHONE),
        gender: normalizeGender(getHl7Element(message, PATIENT.GENDER)),
        dob: getHl7Element(message, PATIENT.DOB),
        emergencyContact: getHl7Element(message, PATIENT.EMERGENCY_CONTACT_NUMBER),
        aadhaarNo: getHl7Element(message, PATIENT.AADHAAR),
        age: calculateAgeFromDOB(getHl7Element(message, PATIENT.DOB) ?? ''),
        id: getHl7Element(message, PATIENT.ID),
        hospitalId: getHl7Element(message, PATIENT.ID),
    };
}
