/**
 * @file handleORM_O01.ts
 * @description Parses HL7 message object into a order data object and creates worklist in DB.
 * @author Quest-Global 
 */

import { Message } from "node-hl7-client";
import { parseORM_O01 } from "./parseORM_O01";

/**
 * Parses HL7 message object and creates worklist in DB.
 *
 * @param {Message} message - The patient data to insert.
 * @returns - Returns work list data.
 */
export async function handleORM_O01(message: Message) {
  const orderData = parseORM_O01(message);

  // TODO: Add API call to create worklist
  return orderData;
}


