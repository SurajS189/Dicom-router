/**
 * @file  fhirToModel.visit.util.ts
 * @description To parse the FHIR Json to model.
 * @author Quest-Global
 */

import { Encounter } from 'fhir/r4';
import { VisitModel } from '../../../../../../modelsManager';

/**
 * This function is to parse the FHIR Json to DB model.
 *
 * @param {any} data - FHIR data.
 * @returns returns data in DB format.
 */
export function fhirToModelVisitCreation(data: Encounter): VisitModel {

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
