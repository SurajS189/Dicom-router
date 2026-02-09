/**
 * @file  environment-config.ts
 * @description Defines global application environment variable type.
 * @author Quest-Global
 */

import { CONFIGURATION_SERVICE } from './configuration-service.model';

export type EnvironmentConfig = {
  HL7_PORT?: string;
  FHIR_PORT?: string;
  ORTHANC_MANAGER_PORT?: string;
  DICOM_AETITLE?: string;
  DICOM_PORT?: number;
  DATABASE_SCHEMA?: string;
  ORTHANC_STATUS_URL?: string;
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
  TOKEN_RETRY_COUNT?: string;
  ORTHANC_WORKLIST_FOLDER_PATH: string;
  ORTHANC_START_STOP_PROCESS_INTERVAL_MS?: number;
  MWL_RETRIVE_WORKLIST_PROCESS_INTERVAL_MS?: number;
  HL7_SENDING_TIMEOUT_MS?: number;
  REPORT_SENDING_APPLICATION: string;
  REPORT_SENDING_FACILITY: string;
  REPORT_DEFAULT_SOURCE?: string;
  REPORT_FETCH_INTERVAL_NAME?: string;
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
  REPLACE_ORTHANC_LUA_SCRIPT?: boolean;
  REPLACE_ORTHANC_RUN_SCRIPT?: boolean;
  TRASHER_CRON_SCHEDULE: string;
  CREATE_WL_WITH_WORKLIST_ID: boolean;
  MAX_LOG_FILE_SIZE_MB: number;
  DICOM_MODALITIES?: Record<string, [string, string, number]>;
}
