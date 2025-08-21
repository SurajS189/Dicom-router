/**
 * @file  fhirToModel.patient.util.ts
 * @description To parse the FHIR Json to model.
 * @author Quest-Global  
 */

import { Patient } from "fhir/r4";
import { PatientModel } from "../../../../../types/create.patient.model";

/**
 * Receives patient data and convert it to model.
 * 
 * @params data - Patient details in FHIR format.
 * @return returns patient details in database format.
 */
export function fhirToModelPatientCreation(data: Patient): PatientModel {

    const emergencyPhone = data.contact?.find
        (contact => contact.relationship?.some(rel => rel.coding?.some(coding => coding.code == "C")))
        ?.telecom?.find(t => t.system === "phone")?.value;

    return {
        patient_name: data.name?.[0]?.text,
        patient_gender: data?.gender || 'unknown',
        patient_address: data.address?.[0]?.text,
        patient_email: data.telecom?.find(t => t.system == "email")?.value,
        patient_phone: data.telecom?.find(t => t.system == "phone")?.value,
        patient_aadhaar_no: data.identifier?.find(t => t.system == "https://uidai.gov.in")?.value,
        patient_dob: data.birthDate,
        patient_emergencycontact: emergencyPhone
    }

}
