/**
 * @file  worklist.model.ts
 * @description Basic sample model file for service request.
 * @author Quest-Global
 */

export type WorklistModel = {
    patientID?: string,
    patientName?: string,
    patientSex?: string | null,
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
    isDeleted?: boolean,
    innovxcareId?: string;
    id?: string,
    source?: string,
    transferStatus?: string,
    externalId?: string,
    // Hints the backend uses to normalize the modality (SR / OT objects); not stored.
    seriesDescription?: string,
    sopClassUids?: string | string[],
    srTitleCode?: string,
    srTemplateId?: string,
}

export type WorklistQueueItem = {
  id?: string;
  study_date?: string;
  modality?: string;
  anatomy?: string;
  study_description?: string;
  reporting_doctor?: string;
  institution_name?: string;
  patient_name?: string;
  patient_id?: string;
  patient_sex?: string;
  patient_age?: string;
  study_number?: string;
  study_uuid?: string;
  created_at?: string;
  pacs_sync_status?: string;
  router_id?: string;
  source?: string;
  transfer_status?: string;
  ascension_number?: string;
  referring_physician?: string;
  patient_meta?: {
    menstrual_period?: string;
    dob?: string;
  };
};

export type WorklistUpdateModel = {
    transferStatus?: string | undefined,
    pacsSyncStatus?: string,
    studyDate?: Date | null,
    studyNumber?: string,
    studyDescription?: string,
    studyDateVal?: string,
    studyUuid?: string,
    numberOfSeries?: number | undefined,
    numberOfImages?: number | undefined,
    isDeleted?: boolean,
    // SR / OT modality hints, sent on update as well as create.
    seriesDescription?: string,
    sopClassUids?: string,
    srTitleCode?: string,
    srTemplateId?: string,
}

export type WorklistCancelModel = {
    cancelOrder: {
        worklistId: string;
        patientId: string;
        visitId: string;
    };
};
