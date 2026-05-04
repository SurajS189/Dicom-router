/**
 * @file  fhir-to-model.service-request.util.ts
 * @description To parse the FHIR Json to model.
 * @author Quest-Global
 */

import { ServiceRequest } from 'fhir/r4';
import { ServiceRequestModel } from '../../../../../../models-manager';
import { findSourceAndDestinations } from '../../../../../../utilities/find-source-destination';

/**
 * This function is to parse the FHIR Json to model.
 *
 * @param {any} data - FHIR data.
 * @returns returns data in DB format.
 */
export function fhirToModelServiceRequestCreation(data: ServiceRequest): ServiceRequestModel {

    if (!data?.meta?.source) {
        throw new Error(`Meta source: ${data?.meta?.source} is not valid or not found in the FHIR meta.source`);
    }

    const result = findSourceAndDestinations(data?.meta?.source || '');
    const receivingSource = result?.source?.UNIQUE_SOURCE_ID ?? '';

    if (!receivingSource) {
        throw new Error(`Receiving source: ${receivingSource} is not configured in the system for meta source: ${data?.meta?.source}`);
    }

    const serviceRequest: ServiceRequestModel = {
        worklist: {
            patientID: data?.subject?.identifier?.value,
            patientName: data?.subject?.display,
            studyDate: data?.occurrenceDateTime ? new Date(data?.occurrenceDateTime) : null,
            modality: data?.code?.coding?.[0]?.display,
            anatomy: data?.bodySite?.[0]?.coding?.[0]?.display,
            referringPhysician: data?.requester?.display,
            reportingDoctor: data?.performer?.[0]?.display,
            source: receivingSource,
            externalId: data?.id ? String(data.id) : undefined,
        },
    };

    return serviceRequest;
}
