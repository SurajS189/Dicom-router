/**
 * @file handleORM_O01.ts
 * @description Parses HL7 message object into a order data object and creates worklist in DB.
 * @author Quest-Global 
 */

import { Message } from "node-hl7-client";
import { parseORM_O01 } from "./parseORM_O01";
import { WorklistService } from "../../../../../../../databaseManager/services";

export async function handleORM_O01(message: Message) {
  const orderData = parseORM_O01(message);
  const order = await WorklistService.create(orderData, '*');
  return order;
}


