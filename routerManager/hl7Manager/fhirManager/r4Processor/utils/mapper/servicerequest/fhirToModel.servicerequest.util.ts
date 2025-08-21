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
        id: uuidv4(),
        patient_id: data?.subject?.identifier?.value,
        patient_name: data?.subject?.display,
        study_date: data?.occurrenceDateTime,
        modality: data?.code?.coding?.[0]?.display,
        anatomy: data?.bodySite?.[0]?.coding?.[0].display,
        referring_physician: data?.requester?.display,
        reporting_doctor: data?.performer?.[0]?.display,
        status: data?.status == CONSTANT.FHIR.STATUS ? CONSTANT.ORTHANC.STATUS: CONSTANT.FHIR.STATUS,
        device_id: CONSTANT.ORTHANC.DEVICE,
        type: CONSTANT.ORTHANC.TYPE,
        is_deleted: false,
        created_at: new Date(),
        pacs_sync_status: data?.status
    }

}
