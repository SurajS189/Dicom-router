/**
 * @file handleQBP_Q11.ts
 * @description Parses HL7 message object into a patient data.
 * @author Quest-Global 
 */

import { Message } from "node-hl7-client";
import { parseQBP_Q11 } from "./parseQBP_Q11";

export async function handleQBP_Q11(message: Message) {
  return parseQBP_Q11(message);
}

