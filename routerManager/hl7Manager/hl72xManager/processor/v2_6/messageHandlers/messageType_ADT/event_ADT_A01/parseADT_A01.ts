/**
 * @file parseADT_A01.ts
 * @description Parses HL7 ADT^A01 message and extracts visit data object.
 * @author Quest-Global 
 */

import { CONSTANT } from "../../../../../../../utilities";
import { VisitModel } from "../../../../../../types/create.visit.model";
import { getHl7DateElement, getHl7Element } from "../../../../../utils";
import { Message } from "node-hl7-client";

const PATIENT = CONSTANT.HL7.V2_6.REGISTER_PATIENT;
const VISIT = CONSTANT.HL7.V2_6.ADMIT_VISIT;

/**
 * Parses HL7 ADT^A01 message and extracts visit data object.
 *
 * @param {Message} message - HL7 ADT^A01 message.
 * @param {string} patient_id - Patient id.
 * @returns - Returns patient visit data.
 */
export function parseADT_A01(message: Message, patient_id: string = ''): VisitModel {
    return {
        visitStatus: getHl7Element(message, VISIT.ACCOUNT_STATUS),
        visitDate: getHl7DateElement(message, VISIT.ADMIT_DATE),
        patientId: patient_id != '' ? patient_id : getHl7Element(message, PATIENT.ID)
    };
}
