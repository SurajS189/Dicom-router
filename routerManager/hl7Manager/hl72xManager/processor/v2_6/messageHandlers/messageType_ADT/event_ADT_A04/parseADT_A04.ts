/**
 * @file parseADT_A04.ts
 * @description Parses HL7 ADT^A04 message and extracts patient data object.
 * @author Quest-Global 
 */

import { CONSTANT } from "../../../../../../../utilities";
import { PatientModel } from "../../../../../../types/create.patient.model";
import { getHl7Element } from "../../../../../utils";
import { Message } from "node-hl7-client";

const PATIENT = CONSTANT.HL7.V2_6.REGISTER_PATIENT;

/**
 * Parses HL7 ADT^A04 message and extracts patient data object.
 *
 * @param {Message} message - HL7 ADT^A04 message.
 * @returns - Returns patient data.
 */
export function parseADT_A04(message: Message): PatientModel {
    return {
        patientName: `${getHl7Element(message, PATIENT.FIRST_NAME)} ${getHl7Element(message, PATIENT.MIDDLE_NAME)} ${getHl7Element(message, PATIENT.LAST_NAME)}`.trim(),
        patientEmail: getHl7Element(message, PATIENT.EMAIL),
        patientAddress: getHl7Element(message, PATIENT.ADDRESS),
        patientPhone: getHl7Element(message, PATIENT.PHONE),
        patientGender: getHl7Element(message, PATIENT.GENDER),
        patientDob: getHl7Element(message, PATIENT.DOB),
        patientEmergencycontact: `${getHl7Element(message, PATIENT.EMERGENCY_CONTACT_FIRST_NAME)} ${getHl7Element(message, PATIENT.MIDDLE_NAME)}`.trim(),
        patientAadhaarNo: getHl7Element(message, PATIENT.AADHAAR),
    };
}