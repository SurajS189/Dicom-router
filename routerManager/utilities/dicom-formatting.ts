/**
 * @file  dicom-formatting.ts
 * @description Utility function to format DICOM values.
 * @author Quest-Global
 */

// Formats a full name string into DICOM Person Name (PN) format: Family^Given^Middle.
export function formatDicomName(name: string): string {
    if (!name || typeof name !== 'string') {
        return '';
    }
    const parts = name.trim().split(/\s+/);
    const givenName = parts[0] || '';
    const middleName = parts[1] || '';
    const familyName = parts.slice(2).join(' ') || '';
    if (parts.length === 1) {
        // Only given name
        return parts[0];
    }
    // Return in DICOM PN format: Family^Given^Middle
    return `${familyName}^${givenName}^${middleName}`;
}

// To convert the date present in db to the VR (value representation) of DA (Date format: YYYYMMDD)
export function formatDateToDA(dateString: string): string {
    if (!dateString) return '';

    const date = new Date(dateString);
    if (isNaN(date.getTime())) return '';

    return date.toISOString().slice(0, 10).replace(/-/g, '');
}

// To convert the date present in db to the VR (value representation) of TM (Time format: HHMMSS)
export function formatTimeToTM(dateString: string): string {
    const date = new Date(dateString);
    return `${String(date.getHours()).padStart(2, '0')}${String(date.getMinutes()).padStart(2, '0')}${String(date.getSeconds()).padStart(2, '0')}`;
}

export function formatAge(ageStr: string): string {
    const age = parseInt(ageStr, 10);
    return `${String(age).padStart(3, '0')}Y`;
}

export function formatPatientSex(sex?: string | null): 'M' | 'F' | 'O' | null {
    if (!sex) return null; // empty value in DICOM

    const sexValue = String(sex).trim().toUpperCase();

    if (sexValue === 'FEMALE' || sexValue === 'F') return 'F';
    if (sexValue === 'MALE' || sexValue === 'M') return 'M';
    if (sexValue === 'OTHER' || sexValue === 'O') return 'O';

    return null;
}
