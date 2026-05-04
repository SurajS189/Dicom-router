/**
 * @file parse-orm-o01.ts
 * @description Parses HL7 ORM^O01 message and extracts order data object.
 * @author Quest-Global
 */

import { ServiceRequestModel } from '../../../../../../../models-manager';
import { WorklistCancelModel } from '../../../../../../../models-manager/worklist.model';
import { calculateAgeFromDOB, CONSTANT, normalizeGender } from '../../../../../../../utilities';
import { findSourceAndDestinations } from '../../../../../../../utilities/find-source-destination';
import { getHl7DateElement, getHl7Element } from '../../../../../utils';
import { Message } from 'node-hl7-client';

const PATIENT = CONSTANT.HL7.V2_6.REGISTER_PATIENT;
const ORDER = CONSTANT.HL7.V2_6.ORDER_CREATE;
const VISIT = CONSTANT.HL7.V2_6.ADMIT_VISIT;
const CANCEL = CONSTANT.HL7.V2_6.ORDER_CANCEL;

/**
 * Parses HL7 ORM^O01 message and extracts order data object.
 *
 * @param {Message} message - HL7 ORM^O01 message.
 * @returns - Returns patient data.
 */
export function parseORM_O01(message: Message): ServiceRequestModel | WorklistCancelModel {
    const orderControl = getHl7Element(message, CANCEL.ORDER_CONTROL);

    if (orderControl === 'CA') {
        const worklistId = getHl7Element(message, CANCEL.WORKLIST_ID) ?? '';
        const patientId = getHl7Element(message, PATIENT.ID) ?? '';
        const visitId = getHl7Element(message, VISIT.ID) ?? '';

        return {
            cancelOrder: {
                worklistId,
                patientId,
                visitId,
            },
        };
    }

    const visitId = getHl7Element(message, VISIT.ID);
    const patientId = getHl7Element(message, PATIENT.ID);
    const result = findSourceAndDestinations(getHl7Element(message, ORDER.SENDING_APP) ?? '');
    const receivingSource = result?.source?.UNIQUE_SOURCE_ID ?? '';

    const patient = {
        id: patientId,
        name: `${getHl7Element(message, PATIENT.FIRST_NAME)} ${getHl7Element(message, PATIENT.MIDDLE_NAME)} ${getHl7Element(message, PATIENT.LAST_NAME)}`.trim(),
        gender: normalizeGender(getHl7Element(message, PATIENT.GENDER)),
        dob: getHl7Element(message, PATIENT.DOB),
        phone: getHl7Element(message, PATIENT.PHONE),
        address: getHl7Element(message, PATIENT.ADDRESS),
        age: calculateAgeFromDOB(getHl7Element(message, PATIENT.DOB) ?? ''),
    };

    const visit = {
        id: visitId,
        visitStatus: getHl7Element(message, VISIT.ACCOUNT_STATUS),
    };

    const worklist = {
        patientID: getHl7Element(message, PATIENT.ID),
        patientName: `${getHl7Element(message, PATIENT.FIRST_NAME)} ${getHl7Element(message, PATIENT.MIDDLE_NAME)} ${getHl7Element(message, PATIENT.LAST_NAME)}`.trim(),
        patientSex: normalizeGender(getHl7Element(message, PATIENT.GENDER)),
        studyDate: getHl7DateElement(message, ORDER.STUDY_DATE),
        studyNumber: getHl7Element(message, ORDER.STUDY_NUMBER),
        studyDescription: getHl7Element(message, ORDER.STUDY_DESCRIPTION),
        modality: getHl7Element(message, ORDER.MODALITY),
        anatomy: getHl7Element(message, ORDER.ANATOMY),
        referringPhysician: getHl7Element(message, ORDER.REFERRING_PHYSICIAN),
        reportingDoctor: getHl7Element(message, ORDER.REPORTING_DOCTOR),
        source: receivingSource,
        externalId: getHl7Element(message, ORDER.STUDY_NUMBER),
    };
    return {
        patient,
        visit,
        worklist,
        ...(visitId && { exam: { visitId } }),
    };
}
