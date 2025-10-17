/**
 * @file  calculate-age.ts
 * @description Enum for gender.
 * @author Quest-Global
 */

/**
 * Calculates age from DOB in HL7 (YYYYMMDD) string format using the current date.
 * @param dob - Date of birth (e.g., '19850512')
 * @returns Age as string, or undefined if input is invalid
 */
export function calculateAgeFromDOB(dob: string): string | undefined {
    if (!dob || dob.length < 8) {
        return undefined;
    }

    const birthYear = parseInt(dob.substring(0, 4), 10);
    const birthMonth = parseInt(dob.substring(4, 6), 10) - 1;
    const birthDay = parseInt(dob.substring(6, 8), 10);

    const birthDate = new Date(birthYear, birthMonth, birthDay);
    const currentDate = new Date();

    let age = currentDate.getFullYear() - birthDate.getFullYear();

    const hasHadBirthdayThisYear =
        currentDate.getMonth() > birthDate.getMonth() ||
        (currentDate.getMonth() === birthDate.getMonth() &&
            currentDate.getDate() >= birthDate.getDate());

    if (!hasHadBirthdayThisYear) {
        age--;
    }

    return age.toString();;
}

