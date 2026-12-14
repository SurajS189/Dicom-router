/**
 * @file  format-patient-name.ts
 * @description Convert a DICOM Person Name (PN) into a plain display name.
 */

/*
 * DICOM PatientName (0010,0010) is `Family^Given^Middle^Prefix^Suffix`, so a name with
 * only a family name arrives as "NIMBALKAR^^^^ ". Empty components are dropped and the
 * rest joined with a space, in DICOM order: "NIMBALKAR^RAMESH^^^" -> "NIMBALKAR RAMESH".
 *
 * A PN can carry several representations separated by "=" (alphabetic=ideographic=phonetic);
 * only the first is used. Returns undefined when nothing is left, so callers can fall back
 * to their own default.
 */
export function formatPatientName(name: any): string | undefined {
    if (name === null || name === undefined) return undefined;

    const alphabetic = String(name).split('=')[0];
    const cleaned = alphabetic
        .split('^')
        .map((part) => part.trim())
        .filter(Boolean)
        .join(' ');

    return cleaned || undefined;
}
