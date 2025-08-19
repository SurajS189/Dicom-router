/**
 * @file  create.serviceRequest.model.ts
 * @description Basic sample model file for service request.
 * @author Quest-Global  
 */

export type ServiceRequestModel = {
    id: string,
    patient_id: string | undefined,
    patient_name: string | undefined,
    study_date: string | undefined,
    modality: string | undefined,
    anatomy: string | undefined,
    referring_physician: string | undefined,
    reporting_doctor: string | undefined,
    status: string,
    device_id: string,
    type: string,
    is_deleted: boolean,
    created_at: Date,
    pacs_sync_status: string
}