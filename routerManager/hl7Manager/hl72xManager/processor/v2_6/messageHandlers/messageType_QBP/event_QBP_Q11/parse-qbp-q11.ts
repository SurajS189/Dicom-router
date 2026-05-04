/**
 * @file parse-qbp-q11.ts
 * @description Parses HL7 QBP^Q11 message and extracts patient data.
 * @author Quest-Global
 */

import { CONSTANT } from '../../../../../../../utilities';
import { getHl7Element } from '../../../../../utils';
import { Message } from 'node-hl7-client';

const PATIENT = CONSTANT.HL7.V2_6.QUERY_REPORT;

/**
 * Parses HL7 QBP^Q11 message and extracts patient data.
 */
export function parseQBP_Q11(message: Message) {
    return {
        patient_id: `${getHl7Element(message, PATIENT.PATIENT_ID)}`
    };
}
