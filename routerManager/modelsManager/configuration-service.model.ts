/**
 * @file  configuration-service.model.ts
 * @description Basic sample model file for Configuration Service.
 * @author Quest-Global
 */

export type HL7Source = {
    UNIQUE_SOURCE_ID?: string;
    TYPE?: 'HL7';
    IP?: string;
    PORT?: string;
    SENDING_APPLICATION?: string;
    SENDING_FACILITY?: string;
    FORWARD_IDS?: string[];
};

export type FHIRSource = {
    UNIQUE_SOURCE_ID?: string;
    TYPE?: 'FHIR';
    API_URL?: string;
    META_SOURCE_DETAIL?: string;
    FORWARD_IDS?: string[];
};

export type DICOMSource = {
    UNIQUE_SOURCE_ID?: string;
    TYPE?: 'DICOM_NODE';
    IP?: string;
    PORT?: number;
    AE_TITLE?: string;
    FORWARD_IDS?: string[];
};

export type ConfigurationSource = HL7Source | FHIRSource | DICOMSource;

export type HL7Destination = {
    DEST_ID?: string;
    TYPE?: 'HL7';
    IP?: string;
    PORT?: number;
    RECEIVING_APPLICATION?: string;
    RECEIVING_FACILITY?: string;
};

export type FHIRDestination = {
    DEST_ID?: string;
    TYPE?: 'FHIR';
    API_URL?: string;
};

export type DICOMDestination = {
    DEST_ID?: string;
    TYPE?: 'DICOM_NODE';
    IP?: string;
    PORT?: number;
    AE_TITLE?: string;
};

export type ConfigurationDestination = HL7Destination | FHIRDestination | DICOMDestination;

export type CONFIGURATION_SERVICE = {
    SOURCES?: ConfigurationSource[];
    DESTINATIONS?: ConfigurationDestination[];
};
