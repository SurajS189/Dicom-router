import type { ServiceRequestModel } from '../models-manager';
import { studyUidFromKey } from '../utilities';
import type { RisStudyRow } from './radio-client';

/**
 * The RIS has no modality column, so it is derived from the free-text procedure name.
 *
 * Matched on WORD BOUNDARIES, never substrings: 'FRACTURE' contains 'CT', so a substring
 * test sends every X-ray fracture study to the worklist (and the MWL) as a CT.
 */
const MODALITY_PATTERNS: ReadonlyArray<readonly [RegExp, string]> = [
    [/\bMRI?\b/, 'MR'],
    [/\bCT\b/, 'CT'],
    [/\b(?:USG|US|ULTRA\w*|SONO\w*|DOPPLER)\b/, 'US'],
    [/\bMAMMO\w*\b/, 'MG'],
    [/\bPET\b/, 'PT'],
    [/\b(?:X-?RAY|XR)\b/, 'XR'],
];

function deriveModality(name: string | null): string {
    const text = (name ?? '').toUpperCase();
    for (const [pattern, modality] of MODALITY_PATTERNS) {
        if (pattern.test(text)) return modality;
    }
    return 'DX';
}

/**
 * SQL Server returns NULL for every absent column, but the shared models (and the
 * backend's Joi schemas behind them) accept `string | undefined`, never null. Normalise
 * at this boundary rather than letting nulls leak into the pipeline.
 */
function text(v: string | null | undefined): string | undefined {
    const trimmed = (v ?? '').replace(/\s+/g, ' ').trim();   // RIS has 'LUMBAR SPINE ', 'Obsteric  3D_4D'
    return trimmed === '' ? undefined : trimmed;
}

function cleanEmail(v: unknown): string | undefined {
    return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(v ?? '')) ? String(v) : undefined;   // backend: Joi.email()|null
}
function cleanPhone(v: unknown): string | undefined {
    const d = String(v ?? '').replace(/\D/g, '');
    return d.length === 10 ? d : undefined;                                              // backend: /^\d{10}$/|null
}
function cleanAge(v: unknown): string | undefined {
    const n = parseInt(String(v ?? ''), 10);
    return Number.isFinite(n) && n >= 0 && n <= 150 ? String(n) : undefined;             // patient.age: Joi.number 0..150
}

/**
 * `Pt_RegNo + Type_of_Invest` — verified unique against the live Radio DB. `Invest_No`
 * repeats within a visit and must NOT be used. Exported because the poller needs the same
 * key to check whether a study is already ingested; two copies of this would silently
 * drift and re-push (or lose) studies.
 */
export function risStudyKey(row: RisStudyRow): string {
    return `${row.VisitId}-${row.DeptNo}`;
}

/** Pt_RegNo (`yyyyMMddHHmmss`, RIS local time) → its registration moment; undefined if malformed. */
export function parseRegNo(regNo: string): Date | undefined {
    const m = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/.exec(regNo);
    return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) : undefined;
}

export function mapRisRow(row: RisStudyRow, siteName?: string): ServiceRequestModel {
    const studyKey = risStudyKey(row);
    const accNo = row.AccNo;
    const hasRealAcc = accNo != null && String(accNo).trim() !== '' && Number(accNo) !== 0;
    const age = cleanAge(row.Age);
    const scan = text(row.ProcedureName);
    const view = text(row.ViewName);
    return {
        patient: {
            id: row.VisitId,
            name: text(row.PatientName),
            gender: text(row.Sex),
            age,
            email: cleanEmail(row.Email),
            // ponytail: address omitted. SPARK's tb_patient_info.address is jsonb and the visit-study
            // validator takes only a string, so any value fails the insert (500). Omitted → DB default object.
            // Upgrade path: backend converts a string to jsonb, then restore `address: text(row.PatientAddress)`.
            phone: cleanPhone(row.Mobile),
            dob: row.DOB ? String(row.DOB) : undefined,
        },
        visit: {
            id: row.VisitId,
            visitDate: parseRegNo(String(row.VisitId)), // real registration time, not the poll time
        },
        worklist: {
            patientID: row.VisitId,
            patientName: text(row.PatientName),
            patientSex: text(row.Sex),
            patientAge: age,
            studyDescription: [scan, view].filter(Boolean).join(' - ') || undefined,   // 'CT Scan - LUMBAR SPINE'
            studyNumber: row.StudyId != null ? String(row.StudyId) : undefined,   // backend Joi.string(); SQL gives a number
            modality: deriveModality(row.ProcedureName),
            anatomy: view ?? scan,
            studyDate: row.StudyDate ? new Date(row.StudyDate) : null,
            ascensionNumber: hasRealAcc ? String(accNo) : studyKey,
            studyUUID: studyUidFromKey(studyKey),
            referringPhysician: text(row.ReferringDoctor),
            // Radio's ReferringInstitution is the referring doctor's centre, not Institution Name.
            institutionName: siteName?.trim() || undefined,
            institutionAddress: text(row.ReferringAddress),
            source: 'RADIO',
            externalId: studyKey,
        },
    };
}
