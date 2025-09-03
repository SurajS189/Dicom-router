/**
 * @file  environment-config.ts
 * @description Defines global application environment variable type.
 * @author Quest-Global
 */

export type EnvironmentConfig = {
  HL7_PORT?: string;
  FHIR_PORT?: string;
  ORTHANC_MANAGER_PORT?: string;
  DATABASE_SCHEMA?: string;
  ORTHANC_STATUS_URL?: string;
  ORTHANC_STOP_WHEN_ROUTER_SHUTDOWN?: string;
  ORTHANC_START_COMMAND_PATH?: string;
  ORTHANC_WORKLIST_PATH?: string;
  ENVIRONMENT_RESOURCE_PATH?: string;
  ENVIRONMENT_LABEL?: string;
  ENVIRONMENT_CHANNEL?: string;
  SERVER_API_URL?: string;
  SERVER_API_USERNAME?: string;
  SERVER_API_PASSWORD?: string;
  S3_UPLOAD_RETRY_COUNT?: string;
  TOKEN_RETRY_COUNT?: string;
}