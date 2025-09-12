/**
 * @file  create.serviceRequest.model.ts
 * @description Basic sample model file for service request.
 * @author Quest-Global  
 */

export type ServiceRequestModel = {
    patientID?: string,
    patientName?: string,
    patientSex?: string,
    studyDate: Date | null,
    studyNumber?: string,
    studyDescription?: string,
    modality?: string,
    anatomy?: string,
    referringPhysician?: string,
    reportingDoctor?: string,
    patientAge?: string,
    studyUUID?: string,
    numberOfSeries?: string,
    numberOfImages?: string,
    ascensionNumber?: string,
    institutionName?: string,
    institutionAddress?: string,
}