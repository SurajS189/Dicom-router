/**
 * @file  normalize-age.ts
 * @description Normalize Age field data
 * @author Quest-Global
 */

const MAX_AGE_YEARS = 150;

/*
 * Converts a patient age to whole years, as a numeric string (the backend patient
 * schema takes an integer 0-150). Accepts:
 *   - a pure integer: "45"
 *   - a DICOM age string (0010,1010): "045Y", "011M", "003W", "010D"
 *     (months/weeks/days are floored to whole years, so infants become "0")
 * Anything else (or an age above 150 years) returns undefined.
 */
export function normalizePatientAge(age: any): string | undefined {
    if (age === null || age === undefined) return undefined;
    const value = String(age).trim().toUpperCase();

    const match = /^(\d{1,3})([YMWD])?$/.exec(value);
    if (!match) return undefined;

    const amount = parseInt(match[1], 10);
    const years = { Y: amount, M: Math.floor(amount / 12), W: Math.floor(amount / 52), D: Math.floor(amount / 365) }[match[2] ?? 'Y'] as number;

    return years <= MAX_AGE_YEARS ? String(years) : undefined;
}
