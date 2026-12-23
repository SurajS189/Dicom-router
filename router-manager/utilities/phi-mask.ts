/**
 * @file phi-mask.ts
 * @description Masks patient identifiers before they reach the logs (R-10, R1-5804).
 */

import { createHash } from 'crypto';

/** Short, non-reversible tag for a patient identifier. Same input gives the same tag, so support can still match lines. */
export function maskPhi(value: unknown): string {
    if (value === undefined || value === null || value === '') return 'none';
    return createHash('sha256').update(String(value)).digest('hex').slice(0, 8);
}
