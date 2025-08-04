/**
 * @file handleADT_A04.ts
 * @description Parses HL7 message object into a patient data object and creates patient in DB.
 * @author Quest-Global 
 */

import { Message } from "node-hl7-client";
import { PatientService } from "../../../../../../../databaseManager/services";
import { parseADT_A04 } from "./parseADT_A04";

export async function handleADT_A04(message: Message) {
  const patientData = parseADT_A04(message);
  const patient = await PatientService.create(patientData, '*');
  return patient;
}

