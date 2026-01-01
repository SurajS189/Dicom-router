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
    return `2.25.${decimal}`;
}
