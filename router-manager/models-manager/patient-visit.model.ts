/**
 * @file  patient-visit.model.ts
 * @description Basic model file for patient visit.
 * @author Quest-Global
 */

import { PatientModel } from './patient.model';
import { VisitModel } from './visit.model';

export type PatientVisitModel = {
    patientVisit: VisitModel
    patient?: PatientModel
}

export type CancelVisitModel = {
    visitId: string;
    patientId: string;
}
