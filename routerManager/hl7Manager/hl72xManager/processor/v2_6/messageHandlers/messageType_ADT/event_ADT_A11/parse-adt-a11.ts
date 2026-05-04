/**
 * @file parse-adt-a11.ts
 * @description Parses HL7 ADT^A11 message and extracts visit ID.
 * @author Quest-Global
 */

import { getHl7Element } from '../../../../../utils';
import { Message } from 'node-hl7-client';
import { CONSTANT } from '../../../../../../../utilities';
import { CancelVisitModel } from '../../../../../../../models-manager/patient-visit.model';

const { CANCEL_VISIT } = CONSTANT.HL7.V2_6;

/**
 * Parses HL7 ADT^A11 message and extracts visit ID.
 *
 * @param {Message} message - HL7 ADT^A11 message
 * @returns visitId
 */
export function parseADT_A11(message: Message): CancelVisitModel {
    return {
        visitId: getHl7Element(message, CANCEL_VISIT.VISIT_ID) ?? '',
        patientId: getHl7Element(message, CANCEL_VISIT.PATIENT_ID) ?? '',
    };
}
