/**
 * @file  create.visit.model.ts
 * @description Basic sample model file for visit.
 * @author Quest-Global
 */

import { PatientModel } from '../../modelsManager/create.patient.model';

export type VisitModel = {
    patientVisit: {
        id?: string;
        visitStatus?: string;
        innovxcareId?: string;
    }
    patient?: PatientModel
}
