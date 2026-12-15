/**
 * @file  environment-config.ts
 * @description Defines global application environment variable type.
 * @author Quest-Global
 */

import { CONFIGURATION_SERVICE } from './configuration-service.model';

export type EnvironmentConfig = {
    ROUTER_NAME?: string;
  HL7_PORT?: number;
  /**
   * Optional bind addresses (R-12). Orthanc manager defaults to 127.0.0.1 because only Orthanc on this host calls it.
   * HL7, FHIR and Labmat are left on all interfaces unless set, because hospital systems reach them from the network.
   */
  ORTHANC_MANAGER_BIND_ADDRESS?: string;
  HL7_BIND_ADDRESS?: string;
  FHIR_BIND_ADDRESS?: string;
  LABMAT_BIND_ADDRESS?: string;
  FHIR_PORT?: number;
  ORTHANC_MANAGER_PORT?: number;
  LABMAT_PORT?: number;
  /** Plain shared key Labmat sends in X-API-Key; hashed into LABMAT_API_KEY_HASH at load. */
  LABMAT_API_KEY?: string;
  LABMAT_API_KEY_HASH?: string;
  /** SHA-256 hex of the key that callers of the manager API (3500) and FHIR Patient (3000) send in X-API-Key. */
  MANAGER_API_KEY_HASH?: string;
  /** Hash of the key being retired during a rotation; accepted alongside MANAGER_API_KEY_HASH until the portal retires it. */
  MANAGER_API_KEY_HASH_PREVIOUS?: string;
  /** Optional PEM file with the CA of a TLS-inspecting proxy. Added to the public roots for signed-URL uploads only. */
  UPLOAD_CA_FILE?: string;
  DICOM_AETITLE?: string;
  DICOM_PORT?: number;
  DATABASE_SCHEMA?: string;
  ORTHANC_STATUS_URL?: string;
  DICOM_CLOUD_UPLOAD_MODE?: 'all' | 'sr-only';
  /** Credential the router uses for Orthanc's REST API; generated on first start (R-02). */
  ORTHANC_API_USERNAME?: string;
  ORTHANC_API_PASSWORD?: string;
  ORTHANC_STOP_WHEN_ROUTER_SHUTDOWN: boolean;
  ORTHANC_START_COMMAND_PATH?: string;
  ORTHANC_EXPORT_FOLDER_PATH?: string;
  ORTHANC_DATA_RETENTION_DAYS?: number;
  ENVIRONMENT_RESOURCE_PATH?: string;
  ENVIRONMENT_LABEL?: string;
  ENVIRONMENT_CHANNEL?: string;
  SERVER_API_URL?: string;
  SERVER_API_USERNAME?: string;
  SERVER_API_PASSWORD?: string;
  S3_UPLOAD_RETRY_COUNT?: number;
  TOKEN_RETRY_COUNT?: number;
  ORTHANC_WORKLIST_FOLDER_PATH: string;
  ORTHANC_START_STOP_PROCESS_INTERVAL_MS?: number;
  MWL_RETRIVE_WORKLIST_PROCESS_INTERVAL_MS?: number;
  HL7_SENDING_TIMEOUT_MS?: number;
  REPORT_SENDING_APPLICATION: string;
  REPORT_SENDING_FACILITY: string;
  REPORT_DEFAULT_SOURCE?: string;
  /**
   * Worklist sources that become MWL (.wl) files for the modality.
   * Defaults to [REPORT_DEFAULT_SOURCE] when unset. Exact match only; no wildcard.
   */
  MWL_SOURCES?: string[];
  REPORT_FETCH_INTERVAL_NAME?: string;
  DEBUG_WORKLISTS_FETCH?: boolean;
  DEBUG_WORKLISTS_FETCH_FROM?: string;
  DEBUG_WORKLISTS_FETCH_TO?: string;
  WORKLISTS_FETCH_INTERVAL_NAME?: string;
  REPORTS_RETRIVE_PROCESS_INTERVAL_MS?: number;
  MWL_CLEANUP_OLD_FILES_PROCESS_INTERVAL_MS?: number;
  MWL_FILE_AGE_THRESHOLD_DAYS?: number;
  S3UPLOAD_PROCESS_INTERVAL_MS?: number;
  S3UPLOAD_RETRY_PROCESS_INTERVAL_MS?: number;
  HTTP_PROXY?: string;
  HTTPS_PROXY?: string;
  LOCAL_DB_PATH?: string;
  LOCAL_DB_RETRY_COUNT?: number;
  LOG_MAX_FILE_AGE_DAYS?: number;
  LOG_TIME_FORMAT: string;
  LOCAL_DB_RETENTION_DAYS?: number;
  QUEUE_RETRY_COUNT?: number;
  QUEUE_RETENTION_DAYS?: number;
  QUEUE_CONCURRENCY?: number;
  CONFIGURATION_SERVICE?: CONFIGURATION_SERVICE;
  TURN_ON_TRASHER?: boolean;
  REPLACE_ORTHANC_CONFIG_JSON?: boolean;
  REPLACE_ORTHANC_BINARY_AND_PLUGIN?: boolean;
  REPLACE_ORTHANC_LUA_SCRIPT?: boolean;
  REPLACE_ORTHANC_RUN_SCRIPT?: boolean;
  ENABLE_PNG_CONVERSION?: boolean;
  TRASHER_CRON_SCHEDULE: string;
  MAX_LOG_FILE_SIZE_MB: number;
  DICOM_MODALITIES?: Record<string, [string, string, number]>;
  HEALTH_CHECK_CRON_SCHEDULE: string;
  HEALTH_CHECK_RESTART_ON_FAILURE?: boolean;
  HEALTH_CHECK_ROUTER_FILE_PATH?: string;
  HEALTH_CHECK_MAXIMUM_LOG_FILES?: number;
  HEALTH_CHECK_RETRY_COUNT_WHEN_DOWN?: number;
  HEALTH_CHECK_RETRY_DELAY_MS?: number;
  RADIO_POLL_INTERVAL_MS?: number;
  RADIO_WINDOW_SLACK_MINUTES?: number;
  RADIO_DB_PORT?: number;
  RADIO_DB_HOST?: string;
  RADIO_DB_USER?: string;
  RADIO_DB_PASSWORD?: string;
  RADIO_DB_NAME?: string;
  /** Pt_RegNo (yyyyMMddHHmmss) to start from on a FIRST run; ignored once a watermark is stored. */
  RADIO_START_FROM?: string;
}
