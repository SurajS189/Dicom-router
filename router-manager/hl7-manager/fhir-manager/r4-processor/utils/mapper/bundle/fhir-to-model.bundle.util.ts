/**
 * @file  fhir-to-model.bundle.util.ts
 * @description To parse the FHIR Json to model.
 * @author Quest-Global
 */

import { Bundle, Encounter, Patient, ServiceRequest } from 'fhir/r4';
import { ServiceRequestModel } from '../../../../../../models-manager';
import { calculateAgeFromDOB, CONSTANT, normalizeGender } from '../../../../../../utilities';
import { findSourceAndDestinations } from '../../../../../../utilities/find-source-destination';

const REGISTERATION = CONSTANT.FHIR.PATIENT_REGISTERATION;

/**
 * This function is to parse the FHIR Json to model.
 *
 * @param {any} data - FHIR data.
 * @returns returns data in DB format.
 */
export function fhirToModelBundleCreation(data: Bundle): ServiceRequestModel {
    if (!data.entry) {
        throw new Error('Invalid FHIR Bundle: missing entries');
    }

    if (!data?.meta?.source) {
        throw new Error(`Meta source: ${data?.meta?.source} is not valid or not found in the FHIR Bundle meta.source`);
    }

    const result = findSourceAndDestinations(data?.meta?.source || '');
    const receivingSource = result?.source?.UNIQUE_SOURCE_ID ?? '';

    if (!receivingSource) {
        throw new Error(`Receiving source: ${receivingSource} is not configured in the system for meta source: ${data?.meta?.source}`);
    }

    // Extract resources from the bundle
    const serviceRequest = data.entry.find((e) => e.resource?.resourceType === 'ServiceRequest')?.resource as ServiceRequest | undefined;

    const patient = data.entry.find((e) => e.resource?.resourceType === 'Patient')?.resource as Patient | undefined;

    const encounter = data.entry.find((e) => e.resource?.resourceType === 'Encounter')?.resource as Encounter | undefined;

    if (!serviceRequest) {
        throw new Error('No ServiceRequest found in the FHIR Bundle');
    }

    const emergencyPhone = patient?.contact
        ?.find((contact) => contact.relationship?.some((rel) => rel.coding?.some((coding) => coding.code == REGISTERATION.EMERGENCY_CONTACT_CODE)))
        ?.telecom?.find((t) => t.system === REGISTERATION.PHONE_SYSTEM)?.value;

    const model: ServiceRequestModel = {
        worklist: {
            patientID: patient?.identifier?.[0]?.value ?? serviceRequest?.subject?.identifier?.value ?? undefined,
            patientName: patient?.name?.[0].text ? patient?.name?.[0].text.trim() : (serviceRequest?.subject?.display ?? undefined),
            studyDate: serviceRequest?.occurrenceDateTime ? new Date(serviceRequest.occurrenceDateTime) : null,
            modality: serviceRequest?.code?.coding?.[0]?.display ?? undefined,
            anatomy: serviceRequest?.bodySite?.[0]?.coding?.[0]?.display ?? undefined,
            referringPhysician: serviceRequest?.requester?.display ?? undefined,
            reportingDoctor: serviceRequest?.performer?.[0]?.display ?? undefined,
            source: receivingSource,
            externalId: serviceRequest?.id ? String(serviceRequest.id) : undefined,
        },
    };

    if (encounter) {
        model.visit = {
            id: encounter.id ?? undefined,
            visitStatus: encounter.extension?.[0]?.valueString ?? undefined,
        };
    }

    if (patient) {
        model.patient = {
            name: patient?.name?.[0]?.text,
            gender: normalizeGender(patient?.gender),
            address: patient?.address?.[0]?.text,
            email: patient?.telecom?.find((t) => t.system == REGISTERATION.EMAIL_SYSTEM)?.value,
            phone: patient?.telecom?.find((t) => t.system == REGISTERATION.PHONE_SYSTEM)?.value,
            uidNumber: patient?.identifier?.find((t) => t.system == REGISTERATION.AADHAAR_SYSTEM)?.value,
            dob: patient?.birthDate,
            emergencyContact: emergencyPhone,
            age: calculateAgeFromDOB(patient?.birthDate ?? ''),
            id: patient?.identifier?.[0]?.value,
        };
    }

    return model;
}
