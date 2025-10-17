/**
 * @file  [upsert.ts]
 * @description Inserts items to the database.
 * @author Quest-Global
 */

import { WorklistModel } from '../../modelsManager/worklist.model';
import { getDb } from '../dbInfra/connection';
import { runWithRetry } from '../dbInfra/dbUtil';

const params$ = (o: Record<string, any>) =>
    Object.fromEntries(Object.entries(o).map(([k, v]) => [`$${k}`, v]));

/**
 * Insert ONLY if the id does not already exist.
 * Returns true if inserted, false if skipped.
 */
export async function upsertFromCloud(raw: WorklistModel): Promise<boolean> {
    const db = await getDb();

    const mapped = {
        ...raw,
        is_deleted: raw.is_deleted ? 1 : 0,
        updated_at: new Date().toISOString(),
    };

    const sql = `
    INSERT INTO tb_worklist (
    id,
    study_date,
    modality,
    anatomy,
    study_description,
    reporting_doctor,
    institution_name,
    patient_name,
    patient_id,
    patient_sex,
    patient_age,
    study_number,
    study_uuid,
    created_at,
    pacs_sync_status,
    router_id,
    is_deleted,
    updated_at
    ) VALUES (
      $id,
      $study_date,
      $modality,
      $anatomy,
      $study_description,
      $reporting_doctor,
      $institution_name,
      $patient_name,
      $patient_id,
      $patient_sex,
      $patient_age,
      $study_number,
      $study_uuid,
      $created_at,
      $pacs_sync_status,
      $router_id,
      $is_deleted,
      $updated_at
    )
    ON CONFLICT(id) DO NOTHING;`;

    const result = await runWithRetry(() => db.run(sql, params$(mapped)));
    if (result.changes === 1) {
        console.log('DB insert:', result.changes);
    }
    return (result?.changes ?? 0) > 0;
}
