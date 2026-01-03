/**
 * @file parseADT_A01.ts
 * @description Parses HL7 ADT^A01 message and extracts visit data object.
 * @author Quest-Global
 */

import { PatientVisitModel } from '../../../../../../../modelsManager';
import { calculateAgeFromDOB, CONSTANT, normalizeGender } from '../../../../../../../utilities';
import { getHl7Element } from '../../../../../utils';
import { Message } from 'node-hl7-client';

const PATIENT = CONSTANT.HL7.V2_6.REGISTER_PATIENT;
const VISIT = CONSTANT.HL7.V2_6.ADMIT_VISIT;

/**
 * Parses HL7 ADT^A01 message and extracts visit data object.
 *
 * @param {Message} message - HL7 ADT^A01 message.
 * @param {string} patient_id - Patient id.
 * @returns - Returns patient visit data.
 */
export function parseADT_A01(message: Message, patient_id: string = ''): PatientVisitModel {
    return {
        patientVisit: {
            visitStatus: getHl7Element(message, VISIT.ACCOUNT_STATUS),
            id: getHl7Element(message, VISIT.ID),
        },
        patient: {
            id: patient_id != '' ? patient_id : getHl7Element(message, PATIENT.ID),
            hospitalId: patient_id != '' ? patient_id : getHl7Element(message, PATIENT.ID),
            name: `${getHl7Element(message, PATIENT.FIRST_NAME)} ${getHl7Element(message, PATIENT.MIDDLE_NAME)} ${getHl7Element(message, PATIENT.LAST_NAME)}`.trim(),
            email: getHl7Element(message, PATIENT.EMAIL),
            address: getHl7Element(message, PATIENT.ADDRESS),
            phone: getHl7Element(message, PATIENT.PHONE),
            gender: normalizeGender(getHl7Element(message, PATIENT.GENDER)),
            dob: getHl7Element(message, PATIENT.DOB),
            emergencyContact: getHl7Element(message, PATIENT.EMERGENCY_CONTACT_NUMBER),
            aadhaarNo: getHl7Element(message, PATIENT.AADHAAR),
            age: calculateAgeFromDOB(getHl7Element(message, PATIENT.DOB) ?? ''),
        },
    };
}
