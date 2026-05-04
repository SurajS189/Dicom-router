/**
 * @file  fhir-to-model.visit.util.ts
 * @description To parse the FHIR Json to model.
 * @author Quest-Global
 */

import { Encounter } from 'fhir/r4';
import { PatientVisitModel } from '../../../../../../models-manager';

/**
 * This function is to parse the FHIR Json to DB model.
 *
 * @param {any} data - FHIR data.
 * @returns returns data in DB format.
 */
export function fhirToModelVisitCreation(data: Encounter): PatientVisitModel {

    return {
        patientVisit: {
            visitStatus: data.extension?.[0]?.valueString,
            id: data?.id
        },
        patient: {
            id: data?.subject?.identifier?.value
        },
    };

}
