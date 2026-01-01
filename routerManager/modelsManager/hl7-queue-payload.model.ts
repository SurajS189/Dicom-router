/**
 * @file  hl7-queue-payload.model.ts
 * @description Basic sample model file for HL7 queue payload.
 * @author Quest-Global
 */

export type HL7SenderQueuePayload = {
    id?: string;
    message: string;
    ip: string;
    port: number;
}
