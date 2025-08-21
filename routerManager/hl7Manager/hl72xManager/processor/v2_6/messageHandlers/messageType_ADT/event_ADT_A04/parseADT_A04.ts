/**
 * @file parseADT_A04.ts
 * @description Parses HL7 ADT^A04 message and extracts patient data object.
 * @author Quest-Global 
 */

import { CONSTANT } from "../../../../../../../utilities";
import { getHl7Element } from "../../../../../utils";
import { Message } from "node-hl7-client";

const PATIENT = CONSTANT.HL7.V2_6.REGISTER_PATIENT;

/**
 * Parses HL7 ADT^A04 message and extracts patient data object.
 *
 * @param {Message} message - HL7 ADT^A04 message.
 * @returns - Returns patient data.
 */
export function parseADT_A04(message: Message) {
    return {
        patient_name: `${getHl7Element(message, PATIENT.FIRST_NAME)} ${getHl7Element(message, PATIENT.MIDDLE_NAME)} ${getHl7Element(message, PATIENT.LAST_NAME)}`.trim(),
        patient_email: getHl7Element(message, PATIENT.EMAIL),
        patient_address: getHl7Element(message, PATIENT.ADDRESS),
        patient_phone: getHl7Element(message, PATIENT.PHONE),
        patient_gender: getHl7Element(message, PATIENT.GENDER),
        patient_dob: getHl7Element(message, PATIENT.DOB),
        patient_emergencycontact: `${getHl7Element(message, PATIENT.EMERGENCY_CONTACT_FIRST_NAME)} ${getHl7Element(message, PATIENT.MIDDLE_NAME)}`.trim(),
        patient_aadhaar_no: getHl7Element(message, PATIENT.AADHAAR),
    };
}