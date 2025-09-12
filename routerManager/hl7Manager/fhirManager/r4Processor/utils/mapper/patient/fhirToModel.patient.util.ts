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
        patientName: data.name?.[0]?.text,
        patientGender: data?.gender || 'unknown',
        patientAddress: data.address?.[0]?.text,
        patientEmail: data.telecom?.find(t => t.system == "email")?.value,
        patientPhone: data.telecom?.find(t => t.system == "phone")?.value,
        patientAadhaarNo: data.identifier?.find(t => t.system == "https://uidai.gov.in")?.value,
        patientDob: data.birthDate,
        patientEmergencycontact: emergencyPhone
    }

}
