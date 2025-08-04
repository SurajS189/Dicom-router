/**
 * @file handleQRY_R02.ts
 * @description Parses HL7 message object into a patient data.
 * @author Quest-Global 
 */

import { Message } from "node-hl7-client";
import { parseQRY_R02 } from "./parseQRY_R02";

export async function handleQRY_R02(message: Message) {
  return parseQRY_R02(message);
}