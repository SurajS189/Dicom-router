/**
 * @file  constants.ts
 * @description Defines global application constants.
 * @author Quest-Global
 */

export default {
    TYPEOF_FUNCTION: 'function',
    TIMESTAMP_PAD_LENGTH: 2,
    PADDING_CHAR: '0',
    ZERO: 0,
    STRING_BASE: 10,
    IS_PORT_IN_USE_TIMEOUT: 1000,
    TOKEN_EXPIRATION: 28800000,
    SERVER_API_URL: 'http://localhost:5005/local/dicom',
    SERVER_API_TIMEOUT: 30000,
    S3_UPLOAD_RETRY_COUNT: '2',
    DEFAULT_EXPIRATION_TIME_SECONDS: 60,
    TOKEN_EXPIRATION_BUFFER_SECONDS: 30,
    MILLISECONDS_PER_SECOND: 1000,
    API_RETRY_COUNT: 3,
    TOKEN_RETRY_COUNT: 3,
    RETRY_DELAY_MS: 1000,
    ENOENT: 'ENOENT',
    DEFAULT_VISIT_STATUS: 'registered',
    OK_STATUS: 'OK',
    UNKNOWN_ERROR: 'Unknown Error',
    DEFAULT_PATIENT_NAME: 'ANONYMOUS',
    PACS_SYNC_STATUS: {
        NOT_STARTED: 'NOT_STARTED',
        SCANNED: 'SCANNED',
    },
    STATUS_CODE: {
        SUCCESS: 200,
        ACCEPT: 202,
        MULTIPLE_CHOICES: 300,
        BAD_REQUEST: 400,
        UNAUTHORIZED: 401,
        NOT_FOUND: 404,
        INTERNAL_SERVER_ERROR: 500,
    },
    REPORT_DELIVERY: {
        QUEUE_NAME: 'Report-Delivery-Queue',
        /** Cap free text so a huge vendor error body never bloats the audit row. */
        MAX_TEXT_LENGTH: 4000,
    },
    VENDOR_API: {
        /** Queue + watermark identity. INTERVAL_NAME is suffixed per vendor. */
        QUEUE_NAME: 'Vendor-Api-Order-Queue',
        INTERVAL_PREFIX: 'vendor-api',
        POLL_INTERVAL_MS: 300000,
        WINDOW_SLACK_MINUTES: 15,
        FETCH_DEFAULT_LOOKBACK_HOURS: 24,
        FETCH_MAX_LOOKBACK_DAYS: 10,
        API_TIMEOUT_MS: 30000,
        /** Refresh a token this long before it actually expires. */
        TOKEN_EXPIRY_BUFFER_MS: 300000,
        /** Cap a parsed expiry, so a mis-parsed vendor date cannot pin a stale token. */
        TOKEN_MAX_TTL_MS: 43200000,
        /**
         * Vendor modality label -> DICOM modality code. Vendors send free text
         * ('MRI', 'USG'); the worklist needs the DICOM code ('MR', 'US').
         */
        MODALITY_MAP: {
            MRI: 'MR',
            MR: 'MR',
            CT: 'CT',
            USG: 'US',
            US: 'US',
            USS: 'US',
            SONO: 'US',
            MAMMO: 'MG',
            MG: 'MG',
            PET: 'PT',
            PT: 'PT',
            XRAY: 'XR',
            XR: 'XR',
            DX: 'DX',
            CR: 'CR',
        } as Record<string, string>,
        DEFAULT_MODALITY: 'DX',
    },
    LABMAT: {
        PORT: 3600,
        VERSION_PATH: '/v1',
        MOUNT_PATH: '/labmat',
        ORDERS_PATH: '/orders',
        SOURCE: 'LABMAT',
        API_KEY_HEADER: 'x-api-key',
        // NOTE: allowed sex/modality values and the studyInstanceUID pattern are the
        // single source of truth in labmat-order.schema.json (the ajv validator).
        // Response envelope values
        RESPONSE: {
            RECEIVED: 'received',
            ERROR: 'error',
        },
        // Validation error catalog. `message` is the base text; the validator
        // may append the offending field path (e.g. "studies[0].accessionNumber").
        ERRORS: {
            INVALID_API_KEY:  { code: 'LM401', message: 'Invalid API key' },
            MISSING_FIELD:    { code: 'LM400', message: 'Missing required field' },
            INVALID_SEX:      { code: 'LM422', message: 'Invalid patientSex (allowed: Male, Female, Other)' },
            INVALID_MODALITY: { code: 'LM423', message: 'Invalid procedureModality (allowed: MR, CT, PT, US, MG, XR, DX)' },
            NO_STUDIES:       { code: 'LM424', message: 'At least one study is required' },
            INVALID_STUDY_UID:{ code: 'LM425', message: 'studyInstanceUID must contain only digits and dots' },
            INTERNAL:         { code: 'LM500', message: 'Internal error, please retry' },
        },
    },
    ENV: {
        LOCAL_ENV: 'local',
        TEST_ENV: 'test',
        CLOUD_ENV: 'deploy',
        PROD_ENV: 'production',
        DEFAULT_ENV: 'default',
        PRD: 'prd',
    },
    HL7: {
        PORT: 2575,
        PROCESS_INTERVAL_MS: 1000,
        SENDING_TIMEOUT_MS: 10000,
        EXIT_CODE: 0,
        MESSAGE_SEGMENT: 'MSA',
        MESSAGE_ACK: 'QAK',
        SERVER_EVENTS: {
            CLOSE: 'close',
            ERROR: 'error',
        },
        ACK_STATUS: {
            APPLICATION_ACCEPT: 'AA',
            APPLICATION_ERROR: 'AE',
            APPLICATION_REJECT: 'AR',
        },
        MESSAGE_HEADER: {
            HEADER: 'MSH',
            VERSION: 'MSH.12',
            SENDING_APP: 'MSH.3',
            SENDING_FACILITY: 'MSH.4',
            RECIEVING_APP: 'MSH.5',
            RECIEVING_FACILITY: 'MSH.6',
            MESSAGE_TYPE: 'MSH.9.1',
            TRIGGER_EVENT: 'MSH.9.2',
            CONTROL_ID: 'MSH.10',
        },
        ID_CONFIG: {
            RANDOM_MAX: 100000, // Generates numbers 0–99999
            RANDOM_PAD_LENGTH: 5, // Ensures 5 digits
            LENGTH: 20, // Total length of the output string
        },
        V2_6: {
            VERSION: '2.6',
            QUERY: {
                MESSAGE_TYPE: 'QBP',
                EVENT: 'Q22',
                PATIENT_ID: 'QPD.3.1',
                ACK: 'QPD.2',
            },
            REGISTER_PATIENT: {
                MESSAGE_TYPE: 'ADT',
                TRIGGER_EVENT: 'A04',
                FIRST_NAME: 'PID.5.1',
                MIDDLE_NAME: 'PID.5.2',
                LAST_NAME: 'PID.5.3',
                EMAIL: 'PID.13.4',
                ADDRESS: 'PID.11.1',
                PHONE: 'PID.13.1',
                GENDER: 'PID.8',
                DOB: 'PID.7',
                EMERGENCY_CONTACT_FIRST_NAME: 'NK1.2.1',
                EMERGENCY_CONTACT_MIDDLE_NAME: 'NK1.2.2',
                EMERGENCY_CONTACT_NUMBER: 'NK1.5',
                AADHAAR: 'PID.19',
                ID: 'PID.3.1',
                ACCOUNT_NUMBER: 'PID.18',
            },
            CANCEL_VISIT: {
                MESSAGE_TYPE: 'ADT',
                TRIGGER_EVENT: 'A11',
                VISIT_ID: 'PV1.19.1',
                PATIENT_ID: 'PID.3.1',
            },
            ADMIT_VISIT: {
                MESSAGE_TYPE: 'ADT',
                TRIGGER_EVENT: 'A01',
                PATIENT_CLASS: 'PV1.2',
                ACCOUNT_STATUS: 'PV1.41',
                ADMIT_DATE: 'PV1.44',
                ID: 'PV1.19.1',
            },
            ORDER_CREATE: {
                MESSAGE_TYPE: 'ORM',
                TRIGGER_EVENT: 'O01',
                ORDER_CONTROL: 'ORC.1',
                STUDY_NUMBER: 'ORC.2',
                SET_ID: 'OBR.1',
                STUDY_DESCRIPTION: 'OBR.4',
                STUDY_DATE: 'OBR.7',
                CLINICAL_INFO: 'ORB.13',
                REFERRING_PHYSICIAN: 'OBR.16',
                MODALITY: 'OBR.24',
                STATUS: 'OBR.25',
                ANATOMY: 'OBR.31',
                REPORTING_DOCTOR: 'OBR.32',
                SCHEDULED_DATE: 'OBR.36',
                SENDING_APP: 'MSH.3',
            },
            ORDER_CANCEL: {
                MESSAGE_TYPE: 'ORM',
                TRIGGER_EVENT: 'O01',
                ORDER_CONTROL: 'ORC.1',
                WORKLIST_ID: 'ORC.2',
            },
            ACKNOWLEDGMENT: {
                MSA_1: 'MSA.1',
            },
            REPORT_BUILD: {
                UNKNOWN_APPLICATION: 'UNKNOWN_APP',
                UNKNOWN_FACILITY: 'UNKNOWN_FACILITY',
                OBX_SEGMENT: {
                    ID_CODE_REPORT: 'REPORT',
                    ID_TEXT_PDF: 'PDF',
                }
            }
        },
    },
    FHIR: {
        PORT: 3000,
        STATUS: 'active',
        PATIENT_REGISTERATION: {
            RESOURCE_TYPE: 'Patient',
            PHONE_SYSTEM: 'phone',
            EMAIL_SYSTEM: 'email',
            AADHAAR_SYSTEM: 'https://uidai.gov.in',
            EMERGENCY_CONTACT_CODE: 'C',
        },
        RESOURCE_TYPE: {
            PATIENT: 'Patient',
            ENCOUNTER: 'Encounter',
            DIAGNOSTIC_REPORT: 'DiagnosticReport',
            DIAGNOSTIC_REPORT_LABEL: 'Diagnostic Report',
            SERVICE_REQUEST: 'ServiceRequest',
            SERVICE_REQUEST_LABEL: 'Service Request',
            BUNDLE: 'Bundle',
        },
        VERSIONS: {
            R4: 'R4',
        },
    },
    DICOM_TAGS: {
        STUDY_INSTANCE_UID: '0020000D',
        ACCESSION_NUMBER: '00080050',
        PATIENT_ID: '00100020',
    },
    ORTHANC: {
        FOLDER_NAME: 'Orthanc',
        PORT: 3500,
        DEVICE: 'ORTHANC',
        DICOM_AETITLE: 'SPARK',
        DICOM_PORT: 4242,
        TYPE: 'AUTO',
        EXIT_CODE: 0,
        WORKLIST_FOLDER_NAME: 'Worklists',
        EXPORT_FOLDER_NAME: 'OrthancSeriesExports',
        STATUS: 'notStarted',
        STATUS_URL: 'http://127.0.0.1:8042',
        ORTHANC_STOP_WHEN_ROUTER_SHUTDOWN: true,
        ORTHANC_START_STOP_PROCESS_INTERVAL_MS: 5000,
        MWL_RETRIVE_WORKLIST_PROCESS_INTERVAL_MS: 15000,
        MWL_CLEANUP_OLD_FILES_PROCESS_INTERVAL_MS: 3600000, // 1 hour
        MWL_FILE_AGE_THRESHOLD_DAYS: 14,
        DATA_RETENTION_DAYS: 14,
        REPLACE_ORTHANC_BINARY_AND_PLUGIN: false,
        // R-17 (R1-5816): copy the bundled template once; keep the operator's orthanc.json on restart.
        REPLACE_ORTHANC_CONFIG_JSON: false,
        REPLACE_ORTHANC_LUA_SCRIPT: true,
        REPLACE_ORTHANC_RUN_SCRIPT: true,
        ENABLE_PNG_CONVERSION: false,
        STABLE_SERIES_ENDPOINT: '/orthanc-handler/stableseries',
        DICOM_MODALITIES: {
            'dvtk': [ 'DVTK', 'IP-ADDRESS', 104 ] as [string, string, number],
        },
    },
    REPORTS: {
        SENDING_APPLICATION: 'IXC_ROUTER_APP',
        SENDING_FACILITY: 'IXC_ROUTER_FACILITY',
        REPORT_FETCH_INTERVAL_NAME: 'reports',
        REPORT_DEFAULT_SOURCE: 'INNOVXCARE-RIS',
        REPORTS_RETRIVE_PROCESS_INTERVAL_MS: 3600000, // 1 hour
        REPORTS_FETCH_DEFAULT_LOOKBACK_HOURS: 24,
        REPORTS_FETCH_MAX_LOOKBACK_DAYS: 10,
        /** tb_worklist.status once the radiologist has finalized the report. */
        WORKLIST_STATUS_COMPLETED: 'completed',
        TRANSFER_STATUS: {
            PENDING: 'PENDING',
            TRANSFERED: 'TRANSFERED',
            FAILED: 'FAILED',
            NA: 'N/A',
        },
    },
    S3MANAGE: {
        S3_UPLOAD_RETRY_COUNT: 2,
        S3UPLOAD_PROCESS_INTERVAL_MS: 1000,
        S3UPLOAD_RETRY_PROCESS_INTERVAL_MS: 1000,
        CONTENT_TYPE_ZIP: 'application/zip',
    },
    WORKLISTS: {
        DEBUG_WORKLISTS_FETCH: false,
        DEBUG_WORKLISTS_FETCH_FROM: '',
        DEBUG_WORKLISTS_FETCH_TO: '',
        WORKLISTS_FETCH_INTERVAL_NAME: 'worklists',
        WORKLIST_FETCH_DEFAULT_LOOKBACK_HOURS : 24,
        WORKLIST_FETCH_MAX_LOOKBACK_DAYS: 10,
    },
    PACKAGE: {
        PLATFORM: {
            WINDOWS: 'win32',
            MAC: 'darwin',
            LINUX: 'linux',
        },
    },
    CONFIG_EDITOR: {
        /** Secrets are shown as a fixed run of asterisks, never at their real length. */
        MASK_LENGTH: 8,
    },
    CONFIGURATION: {
        DEFAULT_CONFIG_DIR_NAME: '.spark-dicom-router',
        DEFAULT_CONFIG_FILE_NAME: 'config.json',
        CONFIG_SELECTION_TIMEOUT_SECONDS: 5,
        APP: 'ixc-dicom-router-app',
        APP_TYPE: 'Backend',
        DEFAULT_LOG_LEVEL: 'info',
        LOG_DIRECTORY: 'logs',
        LOG_TIME_FORMAT: 'YYYY-MM-DD HH:mm:ss',
        LOG_MAX_FILE_AGE_DAYS: 7,
        MAX_LOG_FILE_SIZE_MB: 10,
    },
    RADIO: {
        SOURCE: 'RADIO',
        POLL_INTERVAL_MS: 40000,
        // Re-query this far behind the watermark every poll. Pt_RegNo only moves forward,
        // so without a look-back a study added to an ALREADY-SEEN visit is invisible
        // forever. Re-fetching is free: the pipeline dedups on external_id / study_uuid.
        WINDOW_SLACK_MINUTES: 120,
        /** A fresh router (no stored watermark, no RADIO_START_FROM) starts this far back. */
        DEFAULT_LOOKBACK_HOURS: 24,
        /** Local SQLite worklists_interval key holding the Pt_RegNo watermark. */
        INTERVAL_NAME: 'radio-ris',
    },
    LOCAL_DB: {
        DEFAULT_DIR_NAME: 'local-db',
        NAME: 'innovxcare_router_local',
        MIGRATION_DIR_NAME: 'assets/migrations',
        SQL_TRANSACTION: {
            BEGIN: 'BEGIN;',
            COMMIT: 'COMMIT;',
            ROLLBACK: 'ROLLBACK;',
        },
        // R-10 (R1-5804): 7 days, matching log retention. Override with LOCAL_DB_RETENTION_DAYS.
        RETENTION_DAYS: 7,
        BUSY: 'SQLITE_BUSY',
        RETRY_COUNT: 1,
        DELAY: 50,
        // Rows per bulk-insert chunk. Kept low so (rows x columns) stays under
        // SQLite's bind-variable cap, which is 999 on older builds.
        BULK_INSERT_CHUNK_SIZE: 45,
    },
    RETRY: {
        /** Cap the response body copied into a retry log line, so one huge error page
         *  cannot flood the day's log file. */
        MAX_ERROR_DETAIL_LENGTH: 500,
    },
    QUEUE: {
        RETRY_COUNT: 3,
        /** Base delay before a failed item is re-attempted; multiplied by the attempt number. */
        RETRY_BACKOFF_MS: 30000,
        // R-10 (R1-5804): 7 days. Override with QUEUE_RETENTION_DAYS.
        RETENTION_DAYS: 7,
        CONCURRENCY: 1,
        /**
         * Queues whose items must survive an outage longer than three quick attempts
         * (scan uploads, vendor report delivery): attempts ramp 30s, 60s ... then repeat
         * at the cap, for roughly a day, and are replayed after a restart.
         */
        LONG_RETRY: {
            MAX_ATTEMPTS: 300,
            MAX_BACKOFF_MS: 5 * 60 * 1000,
        },
    },
    CONFIGURATION_SERVICE: {
        SOURCES: [
            {
                UNIQUE_SOURCE_ID: 'hl7_source_1',
                TYPE: 'HL7',
                IP: 'IP-ADDRESS-1',
                PORT: 58822,
                SENDING_APPLICATION: 'SENDER_QUERY_APP',
                SENDING_FACILITY: 'SENDER_QUERY_FACILITY',
                FORWARD_IDS: ['destid-2', 'destid-3'],
            },
            {
                UNIQUE_SOURCE_ID: 'fhir_source_1',
                TYPE: 'FHIR',
                API_URL: 'https://example.com/fhir-api-endpoint',
                META_SOURCE_DETAIL: 'fhir-source-meta-sample',
                FORWARD_IDS: ['destid-1', 'destid-3'],
            },
            {
                UNIQUE_SOURCE_ID: 'INNOVXCARE-RIS',
                TYPE: 'HL7',
                IP: 'IP-ADDRESS-2',
                PORT: 64578,
                SENDING_APPLICATION: 'SENDER_QUERY_APP',
                SENDING_FACILITY: 'SENDER_QUERY_FACILITY',
                FORWARD_IDS: ['destid-3', 'destid-2'],
            },
        ],
        DESTINATIONS: [
            {
                DEST_ID: 'destid-1',
                TYPE: 'HL7',
                IP: 'IP-ADDRESS-3',
                PORT: 64578,
                RECEIVING_APPLICATION: 'RECEIVER_APP',
                RECEIVING_FACILITY: 'RECEIVER_FACILITY',
            },
            {
                DEST_ID: 'destid-2',
                TYPE: 'FHIR',
                API_URL: 'https://example.com/fhir-api-endpoint',
            },
            {
                DEST_ID: 'destid-3',
                TYPE: 'DICOM_NODE',
                IP: 'IP-ADDRESS-3',
                PORT: 4242,
                AE_TITLE: 'ORTHANC',
            },
        ],
    },
    ROUTER_HEALTH_CHECK: {
        HEALTH_CHECK_CRON_SCHEDULE: '*/30 * * * * *', // every 30 seconds
        HEALTH_ENDPOINT: '/health',
        RESTART_ON_FAILURE: true,
        ROUTER_FILE_PATH: '',
        RETRY_COUNT_WHEN_DOWN: 3,
        RETRY_DELAY_MS: 15000,
        HEALTH_CHECK_TIMEOUT_MS: 5000,
        RESTART_CHECK_INTERVAL_MS: 5000,
        RESTART_TIMEOUT_MS: 60000,
        MAXIMUM_LOG_FILES: 3,
    },
    TRASHER: {
        TURN_ON_TRASHER: true,
        TRASHER_CRON_SCHEDULE: '0 0 * * *', // run every day
    }
};
