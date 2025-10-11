/**
 * @file  [upsert.ts]
 * @description Inserts items to the database.
 * @author Quest-Global
 */

import { getDb } from '../dbInfra/connection';
import { runWithRetry } from '../dbInfra/dbUtil';

export interface CloudWorklistItem {
  id: string;
  patient_name?: string; patient_id?: string; patient_age?: string; patient_sex?: string;
  study_date?: string | null; study_number?: string; study_description?: string;
  number_of_series?: number | null; number_of_images?: number | null;
  ascension_number?: string; modality?: string; anatomy?: string;
  referring_physician?: string; reporting_doctor?: string; institution_name?: string;
  status?: string; device_id?: string; type?: string; assigned_at?: string | null;
  router_id?: string | null; assigned_to?: string | null; assigned_by?: string | null;
  is_deleted?: boolean; created_at?: string | null; updated_at?: string | null;
  pacs_sync_status?: string | null; study_date_val?: string | null; study_uuid?: string | null;
  series?: unknown[] | null; hospital_name?: string | null; hospital_address?: string | null;
  dicom_data?: Record<string, unknown> | null; external_id?: string | null;
}

const params$ = (o: Record<string, any>) =>
    Object.fromEntries(Object.entries(o).map(([k, v]) => [`$${k}`, v]));

/**
 * Insert ONLY if the id does not already exist.
 * Returns true if inserted, false if skipped.
 */
export async function upsertFromCloud(raw: CloudWorklistItem): Promise<boolean> {
    const db = await getDb();

    const mapped = {
        ...raw,
        is_deleted: raw.is_deleted ? 1 : 0,
        series: JSON.stringify(raw.series ?? []),
        dicom_data: JSON.stringify(raw.dicom_data ?? {})
    };

    const sql = `
    INSERT INTO tb_worklist (
      id, patient_name, patient_id, patient_age, patient_sex, study_date, study_number, study_description,
      number_of_series, number_of_images, ascension_number, modality, anatomy, referring_physician, reporting_doctor,
      institution_name, status, device_id, type, assigned_at, router_id, assigned_to, assigned_by, is_deleted,
      created_at, updated_at, pacs_sync_status, study_date_val, study_uuid, series, hospital_name, hospital_address,
      dicom_data, external_id
    ) VALUES (
      $id, $patient_name, $patient_id, $patient_age, $patient_sex, $study_date, $study_number, $study_description,
      $number_of_series, $number_of_images, $ascension_number, $modality, $anatomy, $referring_physician, $reporting_doctor,
      $institution_name, $status, $device_id, $type, $assigned_at, $router_id, $assigned_to, $assigned_by, $is_deleted,
      $created_at, $updated_at, $pacs_sync_status, $study_date_val, $study_uuid, $series, $hospital_name, $hospital_address,
      $dicom_data, $external_id
    )
    ON CONFLICT(id) DO NOTHING
  `;

    const result = await runWithRetry(() => db.run(sql, params$(mapped)));
    if (result.changes === 1)
    {
        console.log('DB insert:' , result.changes);
    }
    return (result?.changes ?? 0) > 0;
}
