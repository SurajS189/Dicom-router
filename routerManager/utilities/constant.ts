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
    TOKEN_EXPIRATION: 28800000,
    SERVER_API_URL: 'http://localhost:5005/local/dicom',
    SERVER_API_TIMEOUT: 5000,
    S3_UPLOAD_RETRY_COUNT: '2',
    DEFAULT_EXPIRATION_TIME_SECONDS: 60,
    TOKEN_EXPIRATION_BUFFER_SECONDS: 30,
    MILLISECONDS_PER_SECOND: 1000,
    API_RETRY_COUNT: 3,
    TOKEN_RETRY_COUNT: '3',
    RETRY_DELAY_MS: 1000,
    ENOENT: 'ENOENT',
    DEFAULT_VISIT_STATUS: 'Registered',
    EXAM_STATUS: {
        NOT_STARTED: 'notStarted',
        STARTED: 'started',
        SCHEDULED: 'scheduled',
        COMPLETED: 'completed',
        OK: 'OK',
    },
    STATUS_CODE: {
        SUCCESS: 200,
        ACCEPT: 202,
        BAD_REQUEST: 400,
        NOT_FOUND: 404,
        INTERNAL_SERVER_ERROR: 500,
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
        PORT: '2575',
        PROCESS_INTERVAL_MS: 1000,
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
            RANDOM_MAX: 100000,       // Generates numbers 0–99999
            RANDOM_PAD_LENGTH: 5,     // Ensures 5 digits
            LENGTH: 20,               // Total length of the output string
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
                ID: 'PID.2',
                ACCOUNT_NUMBER: 'PID.18',
            },
            QUERY_REPORT: {
                REPORT: 'SCAN_REPORT_QUERY',
                MESSAGE_TYPE: 'QBP',
                TRIGGER_EVENT: 'Q11',
                QUERY: 'QPD',
                QUERY_NAME: 'QPD.1',
                QUERY_TAG: 'QPD.2',
                PATIENT_ID: 'QPD.3.1',
                RESPONSE: {
                    MESSAGE_TYPE: 'RSP',
                    TRIGGER_EVENT: 'K11',
                }
            },
            QUERY_REPORT_LEGACY: {
                REPORT: 'REPORT',
                MESSAGE_TYPE: 'QRY',
                TRIGGER_EVENT: 'R02',
                QUERY: 'QRD',
                PATIENT_ID: 'QRD.8.1',
                DEPARTMENT_DATA_CODE: 'QRD.10',
                RESPONSE: {
                    MESSAGE_TYPE: 'ORF',
                    TRIGGER_EVENT: 'R04',
                }
            },
            ADMIT_VISIT: {
                MESSAGE_TYPE: 'ADT',
                TRIGGER_EVENT: 'A01',
                PATIENT_CLASS: 'PV1.2',
                ACCOUNT_STATUS: 'PV1.41',
                ADMIT_DATE: 'PV1.44',
                ID: 'PV1.19',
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
            }
        }
    },
    FHIR: {
        PORT: '3000',
        VISIT_RESOURCE_TYPE: 'Encounter',
        SERVICE_REQUEST_RESOURCE_TYPE: 'ServiceRequest',
        BUNDLE_RESOURCE_TYPE: 'Bundle',
        STATUS: 'active',
        PATIENT_REGISTERATION: {
            RESOURCE_TYPE: 'Patient',
            PHONE_SYSTEM: 'phone',
            EMAIL_SYSTEM: 'email',
            AADHAAR_SYSTEM: 'https://uidai.gov.in',
            EMERGENCY_CONTACT_CODE: 'C',
        },
        DIAGNOSTIC_REPORT: {
            RESOURCE_TYPE: 'DiagnosticReport',
        }
    },
    ORTHANC: {
        PORT: '3500',
        DEVICE: 'ORTHANC',
        TYPE: 'AUTO',
        EXPORT_FOLDER: 'OrthancSeriesExports',
        STATUS: 'notStarted',
        STATUS_URL: 'http://localhost:8042/system',
        ORTHANC_STOP_WHEN_ROUTER_SHUTDOWN: 'true',
        ORTHANC_START_STOP_PROCESS_INTERVAL_MS: 5000,
        MWL_RETRIVE_WORKLIST_PROCESS_INTERVAL_MS: 15000,
    },
    S3MANAGE: {
        S3_UPLOAD_RETRY_COUNT: 2,
        S3UPLOAD_PROCESS_INTERVAL_MS: 1000,
        S3UPLOAD_RETRY_PROCESS_INTERVAL_MS: 1000,
        CONTENT_TYPE_ZIP: 'application/zip',
    },
    PACKAGE: {
        PLATFORM: {
            WINDOWS: 'win32',
            MAC: 'darwin',
            LINUX: 'linux',
        },
    },
    CONFIGURATION: {
        DEFAULT_CONFIG_DIR_NAME: '.spark-dicom-router',
        DEFAULT_CONFIG_FILE_NAME: 'config.json',
        APP: 'ixc-dicom-router-app',
        APP_TYPE: 'Backend',
        DEFAULT_LOG_LEVEL: 'info',
        LOG_DIRECTORY: 'logs',
        LOG_TIME_FORMAT: 'YYYY-MM-DD HH:mm:ss',
        LOG_MAX_FILE_AGE_DAYS: 7,
    },
    LOCAL_DB: {
        NAME: 'innovxcare_router_local',
        MIGRATION_DIR_NAME: 'assets/migrations',
        SQL_TRANSACTION: {
            BEGIN: 'BEGIN;',
            COMMIT: 'COMMIT;',
            ROLLBACK: 'ROLLBACK;'
        },
        BUSY: 'SQLITE_BUSY',
        RETRY_COUNT: '1',
        DELAY: 50,
    },
};
