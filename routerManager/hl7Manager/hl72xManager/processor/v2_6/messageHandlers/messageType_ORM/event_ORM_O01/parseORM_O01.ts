/**
 * @file parseORM_O01.ts
 * @description Parses HL7 ORM^O01 message and extracts order data object.
 * @author Quest-Global
 */

import { ServiceRequestModel } from '../../../../../../../modelsManager';
import { CONSTANT } from '../../../../../../../utilities';
import { getHl7DateElement, getHl7Element } from '../../../../../utils';
import { Message } from 'node-hl7-client';

const PATIENT = CONSTANT.HL7.V2_6.REGISTER_PATIENT;
const ORDER = CONSTANT.HL7.V2_6.ORDER_CREATE;
const VISIT = CONSTANT.HL7.V2_6.ADMIT_VISIT;

/**
 * Parses HL7 ORM^O01 message and extracts order data object.
 *
 * @param {Message} message - HL7 ORM^O01 message.
 * @returns - Returns patient data.
 */
export function parseORM_O01(message: Message): ServiceRequestModel {
    const visitId = getHl7Element(message, VISIT.ID);
    return {
        worklist: {
            patientID: getHl7Element(message, PATIENT.ID),
            patientName: `${getHl7Element(message, PATIENT.FIRST_NAME)} ${getHl7Element(message, PATIENT.MIDDLE_NAME)} ${getHl7Element(message, PATIENT.LAST_NAME)}`.trim(),
            patientSex: getHl7Element(message, PATIENT.GENDER),
            studyDate: getHl7DateElement(message, ORDER.STUDY_DATE),
            studyNumber: getHl7Element(message, ORDER.STUDY_NUMBER),
            studyDescription: getHl7Element(message, ORDER.STUDY_DESCRIPTION),
            modality: getHl7Element(message, ORDER.MODALITY),
            anatomy: getHl7Element(message, ORDER.ANATOMY),
            referringPhysician: getHl7Element(message, ORDER.REFERRING_PHYSICIAN),
            reportingDoctor: getHl7Element(message, ORDER.REPORTING_DOCTOR)
        },
        ...(visitId && {
            visitExam: { visitId }
        }),
    };
}
