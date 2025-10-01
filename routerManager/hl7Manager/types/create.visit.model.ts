/**
 * @file  create.visit.model.ts
 * @description Basic sample model file for visit.
 * @author Quest-Global
 */

import { PatientModel } from './create.patient.model';

export type VisitModel = {
    patientVisit: {
        visitStatus?: string;
    }
    patient?: PatientModel
}
