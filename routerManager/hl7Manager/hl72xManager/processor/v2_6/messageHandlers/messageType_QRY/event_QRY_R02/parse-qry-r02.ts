/**
 * @file parse-qry-r02.ts
 * @description Parses HL7 QRY^R02 message and extracts patient data.
 * @author Quest-Global
 */

import { CONSTANT } from '../../../../../../../utilities';
import { getHl7Element } from '../../../../../utils';
import { Message } from 'node-hl7-client';

const PATIENT = CONSTANT.HL7.V2_6.QUERY_REPORT_LEGACY;

/**
 * Parses HL7 QRY^R02 message and extracts patient data.
 */
export function parseQRY_R02(message: Message) {
    return {
        patient_id: `${getHl7Element(message, PATIENT.PATIENT_ID)}`
    };
}
