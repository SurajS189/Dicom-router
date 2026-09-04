/**
 * @file  deterministic-uid.util.ts
 * @description Stable DICOM UID derived from a vendor key.
 */

import { createHash } from 'crypto';

/**
 * Derive a DICOM UID deterministically from an arbitrary key.
 *
 * Deterministic matters: the backend dedups worklists on `router_id + study_uuid`, so
 * re-polling the same order MUST produce the same UID or every poll creates a duplicate
 * study. Use this whenever a vendor gives us no DICOM UID of its own.
 * (`generateDicomUid()` is the RANDOM counterpart, for genuinely new studies.)
 */
export function studyUidFromKey(key: string): string {
    const md5 = createHash('md5').update(key).digest('hex');
    const uid = `2.25.${BigInt(`0x${md5}`).toString(10)}`;
    return uid.length <= 64 ? uid : uid.slice(0, 64);
}
