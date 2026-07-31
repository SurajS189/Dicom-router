/**
 * @file  normalize-age.ts
 * @description Normalize Age field data
 * @author Quest-Global
 */

/*
 * This function checks for age and reject if it contains string like Y in age: 999Y.
 */
export function normalizePatientAge(age: any): string | undefined {
    if (age === null || age === undefined) return undefined;
    const value = String(age).trim();
    // Allow only pure integers
    if (!/^\d+$/.test(value)) return undefined;
    return value;
}
