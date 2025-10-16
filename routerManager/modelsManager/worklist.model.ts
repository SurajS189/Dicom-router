/**
 * @file  worklist.model.ts
 * @description Model file for Worklist.
 * @author Quest-Global
 */

export type WorklistModel = {
    id: string;
    study_date?: string | null;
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
    study_uuid?: string | null;
    created_at?: string | null;
    pacs_sync_status?: string | null;
    router_id?: string | null;
    is_deleted?: boolean;
    updated_at?: string | null;
};
