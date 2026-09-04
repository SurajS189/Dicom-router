/**
 * @file  labmat-order.model.ts
 * @description Shape of the order payload Labmat POSTs to /v1/labmat/orders.
 *              Mirrors the public spec (docs/labmat-integration-api.md, Section 3).
 * 
 */

export type LabmatPatient = {
    patientId: string;          
    patientName: string;        
    patientAge?: string;        
    patientSex?: string;        
    patientDob?: string;        
    patientAddress?: string;
    patientPhoneNumber: string; 
    patientEmail?: string;
    occupation?: string;
    companyName?: string;
    historyText?: string;
};

export type LabmatRelative = {
    name?: string;
    relationship?: string;
    phoneNumber?: string;
    email?: string;
};

export type LabmatReferral = {
    referralType?: string;              // Doctor | Genetic Counselling Center | Other
    referringName?: string;
    referringPhone?: string;
    referringEmail?: string;
    referringInstitutionName?: string;
    referringAddress?: string;
};

export type LabmatInsurance = {
    companyName?: string;
    policyNumber?: string;
    validFrom?: string;
    validTo?: string;
};

export type LabmatVisit = {
    visitId: string;                 // MANDATORY - unique per visit (external)
    prescriptionOrderText?: string;
};

export type LabmatStudy = {
    studyDate?: string;              // ISO 8601 date-time (required for worklist)
    studyId?: string;
    studyDescription: string;        // MANDATORY (worklist)
    procedureModality: string;       // MANDATORY (worklist) - MR|CT|PT|US|MG|XR|DX
    procedureAnatomy?: string;
    accessionNumber: string;         // MANDATORY - unique per study (report correlation)
    statStatus?: boolean;            // urgent flag
    pndtStatus?: boolean;
    studyInstanceUID: string;        // MANDATORY - globally unique (digits + ".")
    institutionName?: string;
};

/**
 * The full order body. One order = one patient + one visit + one-or-more studies.
 */
export type LabmatOrder = {
    patient: LabmatPatient;
    relative?: LabmatRelative;
    referral?: LabmatReferral;
    insurance?: LabmatInsurance;
    visit: LabmatVisit;
    studies: LabmatStudy[];          
};
