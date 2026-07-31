import { randomUUID } from 'crypto';

/**
 * Generates a DICOM-compliant UID using a UUID-derived OID.
 *
 * Root: 2.25 (UUID → OID mapping per ITU-T X.667)
 */
export function generateDicomUid(): string {
    const uuid = randomUUID().replace(/-/g, '');

    // Convert UUID hex → decimal
    const decimal = BigInt(`0x${  uuid}`).toString(10);

    // 2.25.<decimal>
    const dicomUid = `2.25.${decimal}`;
    // Safety check: DICOM UIDs must be <= 64 chars
    if (dicomUid.length <= 64) {
        return dicomUid;
    }

    return dicomUid.slice(0,63);
}
