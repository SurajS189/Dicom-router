/**
 * @file  worklist.model.ts
 * @description Basic sample model file for service request.
 * @author Quest-Global
 */

export type WorklistModel = {
    patientID?: string,
    patientName?: string,
    patientSex?: string,
    studyDate?: Date | null,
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
    pacsSyncStatus?: string,
    routerId?: string,
    isDeleted?: string,
    innovxcareId?: string;
    id?: string,
    source?: string,
    transferStatus?: string,
}


export type WorklistUpdateModel = {
    transferStatus?: string | undefined,
    pacsSyncStatus?: string,
    studyDate?: Date | null,
    studyNumber?: string,
    studyDescription?: string,
    studyDateVal?: string,
    studyUuid?: string,
    numberOfSeries?: string,
    numberOfImages?: string,
}
