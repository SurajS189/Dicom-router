/**
 * @file  [mwl.ts]
 * @description Handles MWL functional tables
 * @author Quest-Global
 */

import { getDb } from '../dbInfra/connection';
import { runWithRetry } from '../dbInfra/dbUtil';
/**
 * Record shape for pending items (matches the slim tb_worklist schema).
 */
export interface PendingItem {
  id: string;
  patient_name?: string | null;
  patient_id?: string | null;
  study_date?: string | null;
  study_number?: string | null;
  study_description?: string | null;
  number_of_series?: number | null;
  number_of_images?: number | null;
  ascension_number?: string | null;
  modality?: string | null;
  anatomy?: string | null;
  referring_physician?: string | null;
  reporting_doctor?: string | null;
  institution_name?: string | null;
  status?: string | null;
  device_id?: string | null;
  type?: string | null;
  assigned_at?: string | null;
  router_id?: string | null;
  assigned_to?: string | null;
  assigned_by?: string | null;
  is_deleted?: number | null; // 0/1
  created_at?: string | null;
  updated_at?: string | null;
  pacs_sync_status?: string | null;
  study_date_val?: string | null;
  study_uuid?: string | null;
  series?: string | null;       // JSON text
  hospital_name?: string | null;
  hospital_address?: string | null;
  dicom_data?: string | null;   // JSON text
  external_id?: string | null;
}

export type MWLUpdateStatus = 'created' | 'notCreated';

/**
 * Fetch all worklist rows that are:
 *  - not deleted (w.is_deleted = 0)
 *  - not yet marked as MWL created (COALESCE(s.mwl_created, 0) = 0)
 * Ordered by study_date.
 */
export async function getAllPendingItems(): Promise<PendingItem[]> {
    const db = await getDb();
    const rows = await runWithRetry(() =>
        db.all<PendingItem[]>(
            `
      SELECT w.*
      FROM tb_worklist w
      LEFT JOIN tb_mwl_status s ON s.id = w.id
      WHERE COALESCE(s.mwl_created, 0) = 0
        AND COALESCE(w.is_deleted, 0) = 0
      ORDER BY w.study_date
      `
        )
    );
    return rows as unknown as PendingItem[];
}

/** Nest-safe unit of work (plays nice if an outer transaction already exists) */
async function withSavepoint<T>(name: string, fn: () => Promise<T>): Promise<T> {
    const db = await getDb();
    await db.exec(`SAVEPOINT ${name};`);
    try {
        const res = await fn();
        await db.exec(`RELEASE ${name};`);
        return res;
    } catch (e) {
        await db.exec(`ROLLBACK TO ${name}; RELEASE ${name};`);
        throw e;
    }
}

/**
 * Update MWL status for a single worklist id.
 *
 * @param id     tb_worklist.id
 * @param status 'created' | 'notCreated'
 * @param note   Optional note/error to store when status = 'notCreated'
 *
 * created:
 *  - Upsert: mwl_created=1, mwl_created_at=now, retry_count=0, last_error=NULL
 *
 * notCreated:
 *  - Upsert: mwl_created=0, retry_count += 1, last_error = note
 */
export async function updateStatusOfPendingItems(
    id: string,
    status: MWLUpdateStatus,
    note?: string
): Promise<void> {
    if (!id) return;

    await withSavepoint('mwl_single', async() => {
        const db = await getDb();

        if (status === 'created') {
            const sql = `
        INSERT INTO tb_mwl_status (id, mwl_created, mwl_created_at, retry_count, last_error)
        VALUES ($id, 1, datetime('now'), 0, NULL)
        ON CONFLICT(id) DO UPDATE SET
          mwl_created    = 1,
          mwl_created_at = datetime('now'),
          retry_count    = 0,
          last_error     = NULL
      `;
            await runWithRetry(() => db.run(sql, { $id: id }));
        } else { // 'notCreated'
            const sql = `
        INSERT INTO tb_mwl_status (id, mwl_created, retry_count, last_error)
        VALUES ($id, 0, 1, $note)
        ON CONFLICT(id) DO UPDATE SET
          mwl_created = 0,
          retry_count = tb_mwl_status.retry_count + 1,
          last_error  = $note
      `;
            const msg = (note ?? 'MWL not created').toString();
            await runWithRetry(() => db.run(sql, { $id: id, $note: msg }));
        }
    });
}
