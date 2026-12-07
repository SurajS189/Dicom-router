/**
 * @file  labmat-to-model.util.ts
 * @description Translates a Labmat order into the internal ServiceRequestModel(s)
 *              understood by WorklistService. One order fans out into ONE model
 *              per study, all sharing the same patient + visit.
 *
 */

import { LabmatOrder, PatientModel, ServiceRequestModel, VisitModel } from '../../models-manager';
import { calculateAgeFromDOB, normalizeGender } from '../../utilities';

/** Extract whole-year age from strings like "35Y" / "35 yrs" / "35". Returns a digit-string or undefined. */
function extractAgeYears(age: string | undefined): string | undefined {
    if (!age) return undefined;
    const match = String(age).match(/\d+/);
    return match ? match[0] : undefined;
}

/** Earliest parseable studyDate in the order, or undefined if none has one. */
export function earliestStudyDate(studies: { studyDate?: string }[]): Date | undefined {
    const times = studies.map((s) => Date.parse(s.studyDate ?? '')).filter(Number.isFinite);
    return times.length ? new Date(Math.min(...times)) : undefined;
}

/**
 * Map one Labmat order to an array of ServiceRequestModel — one per study.
 *
 * @param order  - the validated Labmat order
 * @param source   - source tag stored on the worklist (CONSTANT.LABMAT.SOURCE)
 * @param siteName - router's configured site name used only when Labmat omits Institution Name
 */
export function mapLabmatOrderToServiceRequests(
    order: LabmatOrder,
    source: string,
    siteName?: string,
): ServiceRequestModel[] {
    const { patient: p, relative: r, referral: ref, visit: v, studies } = order;
    const normalizedSex = normalizeGender(p.patientSex); // "Male" -> "M" (service converts to "male" for API)

    // ---- Built ONCE, shared by every study ---------------------------------
    const patient: PatientModel = {
        id: p.patientId,                                  // external id -> dedup key
        name: p.patientName,
        gender: normalizedSex,
        dob: p.patientDob,
        age: extractAgeYears(p.patientAge) ?? calculateAgeFromDOB((p.patientDob ?? '').replace(/-/g, '')),
        address: p.patientAddress,
        phone: p.patientPhoneNumber,
        email: p.patientEmail,
        occupation: p.occupation,
        company: p.companyName,
        healthComplaint: p.historyText,
        emergencyContact: r?.phoneNumber,
        emergencyContactName: r?.name,
        emerContactRelationship: r?.relationship,

    };

    const visit: VisitModel = {
        id: v.visitId,                                    // external id -> dedup key
        referringType: ref?.referralType,
        markUrgent: studies.some((s) => s.statStatus === true), // any STAT study -> urgent visit
        // The contract has no order time; the earliest study time is the closest real one.
        visitDate: earliestStudyDate(studies),
        // TODO(Gap-1): visit.prescriptionOrderText has no backend home yet.
    };

    // ---- One worklist per study --------------------------------------------
    return studies.map((s) => ({
        patient,
        visit,
        worklist: {
            patientID: p.patientId,                       // must match patient.id -> drives patient dedup
            patientName: p.patientName,
            patientSex: normalizedSex,
            patientAge: p.patientAge,                     // worklist keeps the raw "35Y" string
            studyDate: s.studyDate ? new Date(s.studyDate) : null,
            studyNumber: s.studyId,
            studyDescription: s.studyDescription,
            modality: s.procedureModality,
            anatomy: s.procedureAnatomy,
            ascensionNumber: s.accessionNumber,           // report-correlation key
            studyUUID: s.studyInstanceUID,                // storage + dedup key (do NOT drop)
            // Referring Institution Name is a separate field and is intentionally not used here.
            institutionName: s.institutionName?.trim() || siteName?.trim(),
            referringPhysician: ref?.referringName,
            source,                                        // "LABMAT"
            externalId: s.accessionNumber,                 // router-local worklist id
            // TODO(Gap-1): studies[].pndtStatus has no backend home yet.
        },
    }));
}
