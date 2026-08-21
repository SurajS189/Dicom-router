/**
 * @file  configuration-service.model.ts
 * @description Basic sample model file for Configuration Service.
 * @author Quest-Global
 */

export type HL7Source = {
    UNIQUE_SOURCE_ID: string;
    TYPE: 'HL7';
    IP?: string;
    PORT?: string;
    SENDING_APPLICATION?: string;
    SENDING_FACILITY?: string;
    FORWARD_IDS?: string[];
};

export type FHIRSource = {
    UNIQUE_SOURCE_ID: string;
    TYPE: 'FHIR';
    API_URL?: string;
    META_SOURCE_DETAIL?: string;
    FORWARD_IDS?: string[];
};

export type DICOMSource = {
    UNIQUE_SOURCE_ID: string;
    TYPE: 'DICOM_NODE';
    IP?: string;
    PORT?: number;
    AE_TITLE?: string;
    FORWARD_IDS?: string[];
};

export type RadioSource = {
    UNIQUE_SOURCE_ID: string;
    TYPE: 'RADIO'; 
    FORWARD_IDS?: string[];
}

export type ConfigurationSource = HL7Source | FHIRSource | DICOMSource | RadioSource;

export type HL7Destination = {
    DEST_ID: string;
    TYPE: 'HL7';
    IP?: string;
    PORT?: number;
    RECEIVING_APPLICATION?: string;
    RECEIVING_FACILITY?: string;
};

export type FHIRDestination = {
    DEST_ID: string;
    TYPE: 'FHIR';
    API_URL?: string;
};

export type DICOMDestination = {
    DEST_ID: string;
    TYPE: 'DICOM_NODE';
    IP?: string;
    PORT?: number;
    AE_TITLE?: string;
};

export type RadioDestination = {
    DEST_ID: string;
    TYPE: 'RIS_FILE';
    OUTPUT_DIR: string;
}

/**
 * Push reports to the RIS device over SFTP. Preferred over RIS_FILE for split-box sites:
 * no OS-level SMB mount, and the transfer is encrypted (reports are PHI).
 * Auth is password OR private key — supply exactly one.
 */
export type RadioSftpDestination = {
    DEST_ID: string;
    TYPE: 'RIS_SFTP';
    HOST: string;
    PORT?: number;              // default 22
    USERNAME: string;
    PASSWORD?: string;
    PRIVATE_KEY_PATH?: string;  // takes precedence over PASSWORD when set
    PASSPHRASE?: string;        // for an encrypted private key
    REMOTE_DIR: string;         // e.g. C:/Shree International/Radio/Aug2026
};

export type ConfigurationDestination = HL7Destination | FHIRDestination | DICOMDestination | RadioDestination | RadioSftpDestination;

export type CONFIGURATION_SERVICE = {
    SOURCES?: ConfigurationSource[];
    DESTINATIONS?: ConfigurationDestination[];
};
