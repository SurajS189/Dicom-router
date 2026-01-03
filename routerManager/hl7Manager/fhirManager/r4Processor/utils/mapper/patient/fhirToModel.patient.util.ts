/**
 * @file  fhirToModel.patient.util.ts
 * @description To parse the FHIR Json to model.
 * @author Quest-Global
 */

import { Patient } from 'fhir/r4';
import { calculateAgeFromDOB, CONSTANT, normalizeGender } from '../../../../../../utilities';
import { PatientModel } from '../../../../../../modelsManager';
import { findSourceAndDestinations } from '../../../../../../utilities/find-source-destination';

const REGISTERATION = CONSTANT.FHIR.PATIENT_REGISTERATION;

/**
 * Receives patient data and convert it to model.
 *
 * @params data - Patient details in FHIR format.
 * @return returns patient details in database format.
 */
export function fhirToModelPatientCreation(data: Patient): PatientModel {
    if (!data?.meta?.source) {
        throw new Error(`Meta source: ${data?.meta?.source} is not valid or not found in the FHIR meta.source`);
    }

    const result = findSourceAndDestinations('FHIR', data?.meta?.source || '');
    const receivingSource = result?.source?.UNIQUE_SOURCE_ID ?? '';

    if (!receivingSource) {
        throw new Error(`Receiving source: ${receivingSource} is not configured in the system for meta source: ${data?.meta?.source}`);
    }

    const emergencyPhone = data?.contact?.find(
        contact => contact.relationship?.some(rel => rel.coding?.some(
            coding => coding.code == REGISTERATION.EMERGENCY_CONTACT_CODE
        )
        )
    )?.telecom?.find(t => t.system === REGISTERATION.PHONE_SYSTEM)?.value;

    return {
        name: data?.name?.[0]?.text,
        gender: normalizeGender(data?.gender),
        address: data?.address?.[0]?.text,
        email: data?.telecom?.find(t => t.system == REGISTERATION.EMAIL_SYSTEM)?.value,
        phone: data?.telecom?.find(t => t.system == REGISTERATION.PHONE_SYSTEM)?.value,
        aadhaarNo: data?.identifier?.find(t => t.system == REGISTERATION.AADHAAR_SYSTEM)?.value,
        dob: data?.birthDate,
        emergencyContact: emergencyPhone,
        age: calculateAgeFromDOB(data?.birthDate ?? ''),
        id: data?.identifier?.[0]?.value,
        hospitalId: data?.identifier?.[0]?.value,
    };
}
