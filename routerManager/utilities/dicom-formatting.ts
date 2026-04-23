/**
 * @file  dicom-formatting.ts
 * @description Utility function to format DICOM values.
 * @author Quest-Global
 */

// Formats a full name string into DICOM Person Name (PN) format:
// Family^Given^Middle^Prefix^Suffix
export function formatDicomName(name?: string | null): string {
    if (typeof name !== 'string' || !name.trim()) {
        return '';
    }

    return name;
    /* For future enhancement, if we want to attempt parsing the name into components, we could implement logic here.
    const parts = name.trim().split(/\s+/);

    let familyName = '';
    let givenName = '';
    let middleName = '';

    if (parts.length === 1) {
        // Single name → treat as family name
        familyName = parts[0];
    } else if (parts.length === 2) {
        // Given Family
        givenName = parts[0];
        familyName = parts[1];
    } else {
        // Given Middle... Family
        givenName = parts[0];
        familyName = parts[parts.length - 1];
        middleName = parts.slice(1, -1).join(' ');
    }

    // Prefix and Suffix intentionally left empty since they cannot be inferred reliably from a plain name string
    return `${familyName}^${givenName}^${middleName}^^`;
    */
}

// To convert the date present in db to the VR (value representation) of DA (Date format: YYYYMMDD)
export function formatDateToDA(dateString?: string | null): string {
    if (!dateString) return '';

    const date = new Date(dateString);
    if (isNaN(date.getTime())) return '';

    return date.toISOString().slice(0, 10).replace(/-/g, '');
}

// To convert the date present in db to the VR (value representation) of TM (Time format: HHMMSS)
export function formatTimeToTM(dateString?: string | null): string {
    if (!dateString) return '';

    const date = new Date(dateString);
    if (isNaN(date.getTime())) {
        return '';
    }
    return `${String(date.getUTCHours()).padStart(2, '0')}${String(date.getUTCMinutes()).padStart(2, '0')}${String(date.getUTCSeconds()).padStart(2, '0')}`;
}

export function formatAge(ageStr?: string | null): string {
    if (!ageStr) return '';

    const raw = Number(ageStr);
    if (Number.isNaN(raw)) {
        return '';
    }
    const age = Math.round(raw);
    if (age < 0) {
        return '';
    }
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
