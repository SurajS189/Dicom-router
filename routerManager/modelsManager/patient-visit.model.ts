/**
 * @file  patient-visit.model.ts
 * @description Basic sample model file for visit.
 * @author Quest-Global
 */

import { PatientModel } from './patient.model';

export type PatientVisitModel = {
    patientVisit: {
        id?: string;
        visitStatus?: string;
        innovxcareId?: string;
    }
    patient?: PatientModel
}
