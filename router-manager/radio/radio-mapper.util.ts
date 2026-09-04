
import type { ServiceRequestModel } from '../models-manager';
import { studyUidFromKey } from '../utilities';




function deriveModality(name:string){
    const s = (name || '').toUpperCase();
    if (s.includes('MRI')) return 'MR';
    if (s.includes('CT')) return 'CT';
    if (s.includes('DOPPLER') || s.includes('ULTRA') || s.includes('SONO') || s.includes('USG')) return 'US';
    if (s.includes('MAMMO')) return 'MG';
    if (s.includes('PET')) return 'PT';
    if (s.includes('X-RAY') || s.includes('XRAY')) return 'XR';
    return  'DX';
}

function cleanEmail(v: any): string | undefined {
    return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(v ?? '')) ? String(v) : undefined;   // backend: Joi.email()|null
}
function cleanPhone(v: any): string | undefined {
    const d = String(v ?? '').replace(/\D/g, '');
    return d.length === 10 ? d : undefined;                                              // backend: /^\d{10}$/|null
}
function cleanAge(v: any): string | undefined {
    const n = parseInt(String(v ?? ''), 10);
    return Number.isFinite(n) && n >= 0 && n <= 150 ? String(n) : undefined;             // patient.age: Joi.number 0..150
}

export function mapRisRow(row: any): ServiceRequestModel {
    const studyKey = `${row.VisitId}-${row.DeptNo}`;   // Pt_RegNo + Type_of_Invest — verified unique in live Radio DB (Invest_No repeats within a visit)
    const accNo = row.AccNo;
    const hasRealAcc = accNo != null && String(accNo).trim() !== '' && Number(accNo) !== 0;
    const age = cleanAge(row.Age);
    return {
        patient: {
            id: row.VisitId,
            name: row.PatientName,
            gender: row.Sex,
            age,
            email: cleanEmail(row.Email),
            address: row.PatientAddress,
            phone: cleanPhone(row.Mobile),
            dob: row.DOB,
        },
        visit: {
            id: row.VisitId,
        },
        worklist: {
            patientID: row.VisitId,
            patientName: row.PatientName,
            patientSex: row.Sex,
            patientAge: age,
            studyDescription: row.ProcedureName,
            studyNumber: row.StudyId != null ? String(row.StudyId) : undefined,   // backend Joi.string(); SQL gives a number
            modality: deriveModality(row.ProcedureName),
            anatomy: row.ProcedureName,
            studyDate: row.StudyDate ? new Date(row.StudyDate) : null,
            ascensionNumber: hasRealAcc ? String(accNo) : studyKey,
            studyUUID: studyUidFromKey(studyKey),
            referringPhysician: row.ReferringDoctor,
            institutionName: row.ReferringInstitution,
            institutionAddress: row.ReferringAddress,
            source: 'RADIO',
            externalId: studyKey,
        },
    };
}
