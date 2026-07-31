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

// To validate if the date string is a valid date.
export function isValidDateFormat(dateString?: string | null): dateString is string {
    if (!dateString) return false;
    const date = new Date(dateString);
    return !Number.isNaN(date.getTime());
}

// To convert the date to DT (Date and Time format: YYYYMMDDHHMMSS).
export function formatDateToDT(dateString?: string | null, convertToLocalTime: boolean = true): string {
    if (!isValidDateFormat(dateString)) return '';

    const date = new Date(dateString);
    const { year, month, day, hours, minutes, seconds } = getDateParts(date, convertToLocalTime);
    return `${year}${month}${day}${hours}${minutes}${seconds}`;
}

// To convert the date present in db to the VR (value representation) of DA (Date format: YYYYMMDD)
export function formatDateToDA(dateString?: string | null, convertToLocalTime: boolean = true): string {
    if (!isValidDateFormat(dateString)) return '';

    const date = new Date(dateString);
    const { year, month, day } = getDateParts(date, convertToLocalTime);
    return `${year}${month}${day}`;
}

// To convert the date present in db to the VR (value representation) of TM (Time format: HHMMSS)
export function formatTimeToTM(dateString?: string | null, convertToLocalTime: boolean = true): string {
    if (!isValidDateFormat(dateString)) return '';

    const date = new Date(dateString);
    const { hours, minutes, seconds } = getDateParts(date, convertToLocalTime);
    return `${hours}${minutes}${seconds}`;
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

function getDateParts(date: Date, local: boolean) {
    return {
        year: local ? date.getFullYear() : date.getUTCFullYear(),
        month: String((local ? date.getMonth() : date.getUTCMonth()) + 1).padStart(2, '0'),
        day: String(local ? date.getDate() : date.getUTCDate()).padStart(2, '0'),
        hours: String(local ? date.getHours() : date.getUTCHours()).padStart(2, '0'),
        minutes: String(local ? date.getMinutes() : date.getUTCMinutes()).padStart(2, '0'),
        seconds: String(local ? date.getSeconds() : date.getUTCSeconds()).padStart(2, '0'),
    };
}
