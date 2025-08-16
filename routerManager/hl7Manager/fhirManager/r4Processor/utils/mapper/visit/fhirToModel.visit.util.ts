/**
 * @file  fhirToModel.visit.util.ts
 * @description To parse the FHIR Json to model.
 * @author Quest-Global  
 */

import { Encounter } from "fhir/r4";
import { VisitModel } from "../../../../../types/create.visit.model";

export function fhirToModelVisitCreation(data: Encounter): VisitModel {

    return {
        visit_status: data.extension?.[0]?.valueString ?? null,
        visit_date: data?.period?.start,
        patient_id: data?.subject?.identifier?.value,
    }

}
