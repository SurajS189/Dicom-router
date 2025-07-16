/**
 * @file  [create.patient.controller.ts]
 * @description The controller file for creating a patient.
 * @author Quest-Global  
 */

import { Patient } from "fhir/r4";
import { fhirToModelPatientCreation } from "../../utils/mapper/patient/fhirToModel.patient.util";

export function createPatient(data: Patient) {

    const response = fhirToModelPatientCreation(data);
    return response;
   
}