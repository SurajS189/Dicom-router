/**
 * @file  labmat-to-model.util.ts
 * @description Translates a Labmat order into the internal ServiceRequestModel(s)
 *              understood by WorklistService. One order fans out into ONE model
 *              per study, all sharing the same patient + visit.
 * @author Quest-Global
 */

import { LabmatOrder, PatientModel, ServiceRequestModel, VisitModel } from '../../models-manager';
import { calculateAgeFromDOB, normalizeGender } from '../../utilities';

/** Extract whole-year age from strings like "35Y" / "35 yrs" / "35". Returns a digit-string or undefined. */
function extractAgeYears(age: string | undefined): string | undefined {
    if (!age) return undefined;
    const match = String(age).match(/\d+/);
    return match ? match[0] : undefined;
}

/**
 * Map one Labmat order to an array of ServiceRequestModel — one per study.
 *
 * @param order  - the validated Labmat order
 * @param source - source tag stored on the worklist (CONSTANT.LABMAT.SOURCE)
 */
export function mapLabmatOrderToServiceRequests(order: LabmatOrder, source: string): ServiceRequestModel[] {
    const { patient: p, relative: r, referral: ref, visit: v, studies } = order;

    // ---- Built ONCE, shared by every study ---------------------------------
    const patient: PatientModel = {
        id: p.patientId,                                  // external id -> dedup key
        name: p.patientName,
        gender: normalizeGender(p.patientSex),            // "Male" -> "M" (service converts to "male" for API)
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
        // TODO(Gap-1): relative.email, referral.referringPhone/Email/Address/InstitutionName,
        // and insurance.* have no backend home yet — add once the schema is extended.
    };

    const visit: VisitModel = {
        id: v.visitId,                                    // external id -> dedup key
        referringType: ref?.referralType,
        markUrgent: studies.some((s) => s.statStatus === true), // any STAT study -> urgent visit
        // TODO(Gap-1): visit.prescriptionOrderText has no backend home yet.
    };

    // ---- One worklist per study --------------------------------------------
    return studies.map((s) => ({
        patient,
        visit,
        worklist: {
            patientID: p.patientId,                       // must match patient.id -> drives patient dedup
            patientName: p.patientName,
            patientSex: normalizeGender(p.patientSex),
            patientAge: p.patientAge,                     // worklist keeps the raw "35Y" string
            studyDate: s.studyDate ? new Date(s.studyDate) : null,
            studyNumber: s.studyId,
            studyDescription: s.studyDescription,
            modality: s.procedureModality,
            anatomy: s.procedureAnatomy,
            ascensionNumber: s.accessionNumber,           // report-correlation key
            studyUUID: s.studyInstanceUID,                // storage + dedup key (do NOT drop)
            institutionName: s.institutionName,
            referringPhysician: ref?.referringName,
            source,                                        // "LABMAT"
            externalId: s.accessionNumber,                 // router-local worklist id
            // TODO(Gap-1): studies[].pndtStatus has no backend home yet.
        },
    }));
}
