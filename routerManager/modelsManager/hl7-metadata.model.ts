/**
 * @file  hl7-metadata.model.ts
 * @description Basic sample model file for HL7 metadata.
 * @author Quest-Global
 */

export type HL7MetaData = {
    sendingApplication: string;
    sendingFacility: string;
    receivingApplication?: string;
    receivingFacility?: string;
}
