/**
 * @file  fhirToModel.visit.util.ts
 * @description To parse the FHIR Json to model.
 * @author Quest-Global  
 */

import { Encounter } from "fhir/r4";
import { VisitModel } from "../../../../../types/create.visit.model";

/**
 * This function is to parse the FHIR Json to DB model.
 * 
 * @param {any} data - FHIR data.
 * @returns returns data in DB format.
 */
export function fhirToModelVisitCreation(data: Encounter): VisitModel {

    return {
        visitStatus: data.extension?.[0]?.valueString ?? null,
        visitDate: data?.period?.start ? new Date(data?.period?.start) : null,
        patientId: data?.subject?.identifier?.value,
    }

}
