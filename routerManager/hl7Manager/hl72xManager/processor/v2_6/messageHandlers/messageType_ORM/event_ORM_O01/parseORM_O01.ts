/**
 * @file parseORM_O01.ts
 * @description Parses HL7 ORM^O01 message and extracts order data object.
 * @author Quest-Global 
 */

import { CONSTANT } from "../../../../../../../utilities";
import { getHl7DateElement, getHl7Element } from "../../../../../utils";
import { Message } from "node-hl7-client";
import { v4 as uuidv4 } from 'uuid';

const PATIENT = CONSTANT.HL7.V2_6.REGISTER_PATIENT;
const ORDER = CONSTANT.HL7.V2_6.ORDER_CREATE;

/**
 * Parses HL7 ORM^O01 message and extracts order data object.
 *
 * @param {Message} message - HL7 ORM^O01 message.
 * @returns - Returns patient data.
 */
export function parseORM_O01(message: Message) {
    return {
        id: uuidv4(),
        patient_id: getHl7Element(message, PATIENT.ID),
        patient_name: `${getHl7Element(message, PATIENT.FIRST_NAME)} ${getHl7Element(message, PATIENT.MIDDLE_NAME)} ${getHl7Element(message, PATIENT.LAST_NAME)}`.trim(),
        patient_sex: getHl7Element(message, PATIENT.GENDER),
        study_date: getHl7DateElement(message, ORDER.STUDY_DATE),
        study_number: getHl7Element(message, ORDER.STUDY_NUMBER),
        study_description: getHl7Element(message, ORDER.STUDY_DESCRIPTION),
        modality: getHl7Element(message, ORDER.MODALITY),
        anatomy: getHl7Element(message, ORDER.ANATOMY),
        referring_physician: getHl7Element(message, ORDER.REFERRING_PHYSICIAN),
        reporting_doctor: getHl7Element(message, ORDER.REPORTING_DOCTOR),
        status: getHl7Element(message, ORDER.STATUS),
        device_id: CONSTANT.ORTHANC.DEVICE,
        type: CONSTANT.ORTHANC.TYPE,
        is_deleted: false,
        created_at: new Date(),
        pacs_sync_status: getHl7Element(message, ORDER.STATUS),
    };
}
