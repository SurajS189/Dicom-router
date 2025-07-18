/**
 * @file  [create.patient.controller.ts]
 * @description The controller file for creating a patient.
 * @author Quest-Global  
 */

import { Patient } from "fhir/r4";
import { fhirToModelPatientCreation } from "../../utils/mapper/patient/fhirToModel.patient.util";

export function createPatient(data: Patient) {
    console.log(`Fhir received data: \n`,JSON.stringify(data));
    const response = fhirToModelPatientCreation(data);
    console.log(`\n Fhir parsed data: \n`,JSON.stringify(response));
    return response;
   
}