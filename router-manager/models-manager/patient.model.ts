/**
 * @file  patient.model.ts
 * @description Basic sample model file for Patient.
 * @author Quest-Global
 */

export type PatientModel = {
  id?: string
  name?: string
  email?: string
  address?: string
  phone?: string
  gender?: string | null
  dob?: string
  emergencyContact?: string
  uidNumber?: string
  innovxcareId?: string
  age?: string
  hospitalPatientId?: string
  // Fields already accepted by the backend patient schema (used by Labmat mapping)
  occupation?: string
  company?: string
  healthComplaint?: string
  emergencyContactName?: string
  emerContactRelationship?: string
}
