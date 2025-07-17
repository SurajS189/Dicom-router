/**
 * @file hl7Manager/processor/patient/create.ts
 * @description Parses raw HL7 message string into a structured patient object for create patient.
 * @author Quest-Global 
 */

import { getHl7Element } from '../../utils/getHl7Element.js'
/**
 * Parses raw HL7 message string into a JavaScript object
 * with key details (like patientId, messageControlId, sendingApp, etc).
 * 
 * @param {string} incoming - HL7 message string
 * @returns {object} parsed message data
 */
export function createPatient(incoming) {

    console.log(`Received HL7 message create Patient`);

    return {
        patient_name: `${getHl7Element(incoming, 'PID.5.2')} ${getHl7Element(incoming, 'PID.5.3')} ${getHl7Element(incoming, 'PID.5.1')}`.trim(),
        patient_email: getHl7Element(incoming, 'PID.13.4'),
        patient_address: getHl7Element(incoming, 'PID.11.1'),
        patient_phone: getHl7Element(incoming, 'PID.13.1'),
        patient_gender: getHl7Element(incoming, 'PID.8'),
        patient_dob: getHl7Element(incoming, 'PID.7'),
        patient_emergencycontact: `${getHl7Element(incoming, 'NK1.2.2')} ${getHl7Element(incoming, 'NK1.2.1')}`.trim(),
        patient_aadhaar_no: getHl7Element(incoming, 'PID.19'),
    };
}
