/**
 * @file  fhirToModel.serviceRequest.util.ts
 * @description To parse the FHIR Json to model.
 * @author Quest-Global  
 */

import { ServiceRequest } from "fhir/r4";
import { v4 as uuidv4 } from 'uuid';
import { ServiceRequestModel } from "../../../../../types/create.serviceRequest.model";
import { CONSTANT } from "../../../../../../utilities";

/**
 * This function is to parse the FHIR Json to model.
 * 
 * @param {any} data - FHIR data.
 * @returns returns data in DB format.
 */
export function fhirToModelServiceRequestCreation(data: ServiceRequest): ServiceRequestModel {

    return {
        patientID: data?.subject?.identifier?.value,
        patientName: data?.subject?.display,
        studyDate: data?.occurrenceDateTime ? new Date(data?.occurrenceDateTime) : null,
        modality: data?.code?.coding?.[0]?.display,
        anatomy: data?.bodySite?.[0]?.coding?.[0].display,
        referringPhysician: data?.requester?.display,
        reportingDoctor: data?.performer?.[0]?.display
    }

}
