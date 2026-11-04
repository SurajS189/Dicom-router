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
};

export type LabmatSource = {
    UNIQUE_SOURCE_ID: string;
    TYPE: 'LABMAT';
    FORWARD_IDS?: string[];
};

/**
 * A third-party system exposing a REST API that we POLL for orders.
 *
 * Deliberately vendor-neutral: everything that differs between vendors (base URL,
 * credentials, endpoint paths, the form-field names their API expects) lives here in
 * config. `VENDOR` selects the per-vendor mapper that turns their response rows into
 * `ServiceRequestModel` — that mapper is the ONLY code a new vendor needs.
 */
export type VendorApiSource = {
    UNIQUE_SOURCE_ID: string;
    TYPE: 'VENDOR_API';
    /** Selects the mapper + report adapter, e.g. 'ITDOSE'. */
    VENDOR: string;
    BASE_URL: string;

    /** Login endpoint + the form fields it expects. Omit LOGIN_PATH for a static token. */
    LOGIN_PATH?: string;
    USERNAME?: string;
    PASSWORD?: string;
    CLIENT?: string;
    /** Static bearer token, used when the vendor has no login endpoint. */
    STATIC_TOKEN?: string;

    /** Order-fetch endpoint. */
    WORKLIST_PATH: string;
    /** Vendor's name for each modality it can be queried with, e.g. ['MRI','CT']. */
    MODALITIES?: string[];

    POLL_INTERVAL_MS?: number;
    /** Re-scan this far behind the watermark so edits/late rows are not missed. */
    WINDOW_SLACK_MINUTES?: number;
    FETCH_DEFAULT_LOOKBACK_HOURS?: number;
    FETCH_MAX_LOOKBACK_DAYS?: number;

    FORWARD_IDS?: string[];
};

export type ConfigurationSource = HL7Source | FHIRSource | DICOMSource | VendorApiSource | LabmatSource | RadioSource;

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

/**
 * Write the report straight to a local folder. For a router co-located with the RIS,
 * where RIS_SFTP would mean running an SSH server just to hand a file to the same box.
 */
export type RadioFileDestination = {
    DEST_ID: string;
    TYPE: 'RIS_FILE';
    OUTPUT_DIR: string;         // `{MMMYYYY}` supported, as for RIS_SFTP REMOTE_DIR
    WORD_DIR?: string;          // also save a Word (.doc) copy here, e.g. …/Reports_{MMMYYYY}
};

/**
 * Push reports to the RIS device over SFTP: no OS-level SMB mount to go stale, and the
 * transfer is encrypted (reports are PHI).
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
    REMOTE_DIR: string;         // e.g. C:/Shree International/Radio/{MMMYYYY} -> …/OCT2026 (rotates monthly)
    WORD_DIR?: string;          // also upload a Word (.doc) copy here, e.g. …/Reports_{MMMYYYY}
};

/**
 * Push the finished report back to a third-party REST API.
 * `VENDOR` selects the adapter that builds the vendor-specific request body.
 */
export type VendorApiDestination = {
    DEST_ID: string;
    TYPE: 'VENDOR_API';
    /** Must match a VendorApiSource.VENDOR so credentials/token are shared. */
    VENDOR: string;
    /** Report-upload endpoint, relative to the source's BASE_URL. */
    UPLOAD_PATH: string;
    /** Set when the vendor is NOT a polled source (push-only, e.g. Labmat). */
    BASE_URL?: string;
    /** 'bearer' (default, token from the matching source) or 'none'. */
    AUTH?: 'bearer' | 'none';
    /** 'form' (default, multipart) or 'binary' (raw bytes via PUT, query-string fields). */
    BODY_FORMAT?: 'form' | 'binary';
    /** API token sent as the `token` query parameter. Used with BODY_FORMAT 'binary' (Labmat). */
    TOKEN?: string;
};

export type ConfigurationDestination = HL7Destination | FHIRDestination | DICOMDestination | VendorApiDestination | RadioSftpDestination | RadioFileDestination;

export type CONFIGURATION_SERVICE = {
    SOURCES?: ConfigurationSource[];
    DESTINATIONS?: ConfigurationDestination[];
};
