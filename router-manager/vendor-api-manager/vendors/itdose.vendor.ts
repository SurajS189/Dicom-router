/**
 * @file  itdose.vendor.ts
 * @description ITDose / Sonocare vendor definition.
 *
 * Shape of a real worklist row (verified against the live API):
 *   PatientName  "YASH 15Y/M"        name, age and sex are crammed into ONE field
 *   PatientID    "LSHHI1178192"      groups the studies of one registration
 *   datetimeplo  "2026-07-24 14:51:39"
 *   Age/SEX/FullAddress/Email        ALWAYS empty in practice
 *   Mobile       "9466340054"        sometimes empty
 *   DOB          "8/22/2011"         M/D/YYYY, appears derived from the age
 *   AccessionNumber "2741723"        unique per STUDY
 *   Test_ID      "LSHHI2741723"      = site prefix + AccessionNumber; the report key
 *   ModalityName "MRI"
 *   ReqProcedureDescription "MRI DETAIL"
 *
 * One row = one STUDY. A visit with three studies returns three rows sharing
 * PatientID and datetimeplo.
 */

import { ServiceRequestModel } from '../../models-manager';
import { VendorApiRow, VendorReportUpload } from '../../models-manager/vendor-api.model';
import { CONSTANT, normalizeGender, studyUidFromKey } from '../../utilities';
import { VendorDefinition, VendorMapContext } from './vendor.type';

/** Vendors send empty strings and the literal text "undefined" for missing values. */
function clean(value: unknown): string | undefined {
    if (value === null || value === undefined) return undefined;
    const text = String(value).trim();
    if (text === '' || text.toLowerCase() === 'undefined' || text === '-') return undefined;
    return text;
}

/**
 * Split "ANSHU YADAV 38Y/M" into its parts.
 *
 * Real values that must not break this: "SANTOSH KUMARI 61.0Y/F" (decimal),
 * "ANJALI 12 DAYS(S)/M" (days), "MADHU .Y/F" (age is literally "."), and plain
 * names with no age/sex at all. Anything unparseable degrades to name-only —
 * we never guess a sex or an age.
 */
export function parsePatientName(raw: string | undefined): { name?: string; ageYears?: number; sex?: string } {
    const text = clean(raw);
    if (!text) return {};

    const match = text.match(/^(.*?)[\s,]+([0-9]*\.?[0-9]*)\s*([A-Za-z()\s]*?)\s*\/\s*([MFO])\s*$/i);
    if (!match) return { name: text };

    const [, namePart, numberPart, unitPart, sexPart] = match;
    const name = clean(namePart) ?? text;
    const sex = sexPart ? sexPart.toUpperCase() : undefined;

    const numeric = Number(numberPart);
    if (!Number.isFinite(numeric)) return { name, sex }; // e.g. "MADHU .Y/F"

    // Sub-year units (days/months) floor to 0 — the backend wants whole years.
    const unit = (unitPart || 'Y').toUpperCase();
    const ageYears = unit.startsWith('Y') ? Math.floor(numeric) : 0;
    return { name, ageYears, sex };
}

/** "8/22/2011" (M/D/YYYY) -> "2011-08-22". Returns undefined if unparseable. */
export function parseVendorDob(raw: string | undefined): string | undefined {
    const text = clean(raw);
    if (!text) return undefined;
    const match = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (!match) return undefined;
    const [, a, b, year] = match;
    const first = Number(a);
    const second = Number(b);
    const month = first > 12 ? second : first;
    const day = first > 12 ? first : second;
    if (month < 1 || month > 12 || day < 1 || day > 31) return undefined;
    return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** "2026-07-24 14:51:39" parsed as LOCAL time (bare `new Date(str)` would assume UTC). */
export function parseVendorDateTime(raw: string | undefined): Date | null {
    const text = clean(raw);
    if (!text) return null;
    const match = text.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})$/);
    if (!match) return null;
    const [, y, mo, d, h, mi, s] = match;
    return new Date(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s));
}

/** Backend accepts a 10-digit phone only. */
function cleanPhone(raw: unknown): string | undefined {
    const digits = clean(raw)?.replace(/\D/g, '');
    return digits && digits.length === 10 ? digits : undefined;
}

function toDicomModality(vendorModality: string | undefined): string {
    const key = (vendorModality ?? '').trim().toUpperCase();
    return CONSTANT.VENDOR_API.MODALITY_MAP[key] ?? CONSTANT.VENDOR_API.DEFAULT_MODALITY;
}

export const itdoseVendor: VendorDefinition = {
    key: 'ITDOSE',

    // Test_ID is unique per study and is exactly what ReportUpload expects back,
    // so it is both the dedup key and the report-correlation key.
    studyKey(row: VendorApiRow): string | undefined {
        return clean(row.Test_ID) ?? clean(row.TestID);
    },

    rowModality(row: VendorApiRow): string | undefined {
        return clean(row.ModalityName);
    },

    mapRow(row: VendorApiRow, ctx: VendorMapContext): ServiceRequestModel | null {
        const studyKey = itdoseVendor.studyKey(row);
        const patientId = clean(row.PatientID);
        if (!studyKey || !patientId) return null;

        const parsed = parsePatientName(clean(row.PatientName));
        const name = parsed.name ?? clean(row.PatientName);
        // The dedicated Age/SEX columns come back empty, so the name string is the
        // only real source; fall back to them anyway in case that ever changes.
        const ageYears = parsed.ageYears ?? (clean(row.Age) ? Number(clean(row.Age)) : undefined);
        const sex = parsed.sex ?? clean(row.SEX);
        const age = Number.isFinite(ageYears) ? String(ageYears) : undefined;
        const modality = toDicomModality(clean(row.ModalityName) ?? ctx.modalityName);
        const studyDate = parseVendorDateTime(clean(row.datetimeplo));

        return {
            patient: {
                // PatientID groups a registration's studies, so it keys BOTH patient and
                // visit. datetimeplo cannot be the visit key — live rows for one
                // registration differ by seconds (e.g. 10:35:35 vs 10:35:00).
                id: patientId,
                name,
                gender: normalizeGender(sex),
                age,
                dob: parseVendorDob(clean(row.DOB)),
                phone: cleanPhone(row.Mobile),
                email: clean(row.Email),
                address: clean(row.FullAddress),
                emergencyContactName: clean(row.RelationName),
            },
            visit: {
                id: patientId,
            },
            worklist: {
                patientID: patientId,
                patientName: name,
                patientSex: normalizeGender(sex),
                patientAge: age,
                studyDate,
                studyNumber: clean(row.AccessionNumber),
                studyDescription: clean(row.ReqProcedureDescription),
                modality,
                ascensionNumber: clean(row.AccessionNumber) ?? studyKey,
                studyUUID: studyUidFromKey(studyKey),
                referringPhysician: clean(row.ReferDoctor),
                source: ctx.source,
                externalId: studyKey,
            },
        };
    },

    buildReportUpload(input: VendorReportUpload): Record<string, string | undefined> {
        return { Test_ID: input.externalId, Document_Base64: input.pdfBase64 };
    },
};
