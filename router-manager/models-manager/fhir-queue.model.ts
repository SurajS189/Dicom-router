/**
 * @file  fhir-queue.model.ts
 * @description Defines the FHIR queue payload model.
 * @author Quest-Global
 */

import { FhirResource as FhirResourceR4 } from 'fhir/r4';

//Represents a FHIR Resource Type
type FHIRResourceType = 'Patient' | 'Encounter' | 'DiagnosticReport' | 'ServiceRequest' | 'Bundle' | string;

//Payload structure for FHIR Queue
export interface FHIRQueuePayload {
    resourceType: FHIRResourceType;
    resourceData: FhirResourceR4;
    version: string;
    timestamp?: string;
}

export interface ValidatorConfig {
    resourceType: string;
    label: string;
}
