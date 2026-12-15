/**
 * @file payload-scrub.ts
 * @description Removes patient names from stored data once the work that needs them is finished (R-10, R1-5804).
 * Identifiers the router still needs (study uuid, patient id, external id) are kept.
 */

import type { Knex } from 'knex';
import type { OrthancPayload } from '../../models-manager';
import type { WorklistQueueItem } from '../../models-manager/worklist.model';

/** Returns a copy of a stable-series payload without the patient name. */
export function scrubStableSeriesName(payload: OrthancPayload): OrthancPayload {
    return { ...payload, worklist: { ...payload.worklist, patientName: undefined } };
}

/** Returns a copy of a worklist queue item without the patient name. */
export function scrubWorklistItemName(item: WorklistQueueItem): WorklistQueueItem {
    return { ...item, patient_name: undefined };
}

/** Clears tb_worklist.patient_name for one study. Returns the number of rows changed. */
export async function clearWorklistPatientName(db: Knex, studyUUID: string | undefined): Promise<number> {
    if (!studyUUID) return 0;
    return db('tb_worklist').where({ study_uuid: studyUUID }).update({ patient_name: null });
}
