/**
 * @file  normalize-gender.ts
 * @description Enum for gender.
 * @author Quest-Global
 */

import { GENDER_INPUT_MAP, GENDER_OUTPUT_MAP } from './mappers/gender-map';

/**
 * Converts various user-supplied gender values to standardized DB format ('M', 'F', 'O').
 * Returns null if input is not a recognized gender.
 * @param input - A string like 'male', 'M', 'Female', etc.
 * @returns 'M', 'F', 'O', or null
 */
export function normalizeGender(input: string | undefined | null): string | undefined | null {
    if (input === null || input === undefined) {
        return null;
    }

    const trimmed = input.trim().toLowerCase();
    if (trimmed in GENDER_INPUT_MAP) {
        return GENDER_INPUT_MAP[trimmed as keyof typeof GENDER_INPUT_MAP];
    }
    return undefined;
}

/**
 * Converts a stored gender value ('M', 'F', 'O') into the form the backend expects.
 * Returns null if the value is not recognized.
 *
 * @param storedValue - A stored gender code ('M', 'F', 'O')
 * @returns the backend-accepted code, or null
 */
export function formatGenderForAPI(storedValue: string | undefined | null): string | null {
    if (storedValue && storedValue in GENDER_OUTPUT_MAP) {
        return GENDER_OUTPUT_MAP[storedValue as keyof typeof GENDER_OUTPUT_MAP];
    }
    return null;
}
