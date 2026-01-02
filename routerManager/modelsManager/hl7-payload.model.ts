/**
 * @file  hl7-queue-payload.model.ts
 * @description Basic sample model file for HL7 queue payload.
 * @author Quest-Global
 */
export interface HL7DirectSendPayload {
    id?: string;
    message: string;
    ip: string;
    port: number;
}

export interface HL7ProcessingResult {
    sentTo: string[];
}

export interface HL7Target {
    ID: string;
    IP: string;
    PORT: number;
    RECEIVING_APPLICATION?: string;
    RECEIVING_FACILITY?: string;
}
