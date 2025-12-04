/**
 * @file environment.ts
 * @description Loads application configuration from ~/.spark-dicom-router/config.json to ENVIRONMENT constant.
 * @author Quest-Global
 */

import fs from 'fs';
import os from 'os';
import path from 'path';
import CONSTANT from '../utilities/constant';
import { EnvironmentConfig } from '../modelsManager';
import { loggerService } from '../utilities';

const CONFIG_DIR = path.join(os.homedir(), CONSTANT.CONFIGURATION.DEFAULT_CONFIG_DIR_NAME);
const CONFIG_FILE = path.join(CONFIG_DIR, CONSTANT.CONFIGURATION.DEFAULT_CONFIG_FILE_NAME);

function loadConfigFile(): Partial<EnvironmentConfig> {
    try {
        if (!fs.existsSync(CONFIG_FILE)) {
            // Create default config if missing
            if (!fs.existsSync(CONFIG_DIR)) {
                fs.mkdirSync(CONFIG_DIR, { recursive: true });
            }

            const defaultConfig: Partial<EnvironmentConfig> = {
                HL7_PORT: CONSTANT.HL7.PORT,
                FHIR_PORT: CONSTANT.FHIR.PORT,
                ORTHANC_MANAGER_PORT: CONSTANT.ORTHANC.PORT,
                SERVER_API_URL: CONSTANT.SERVER_API_URL,
                SERVER_API_USERNAME: '',
                SERVER_API_PASSWORD: '',
                ORTHANC_STATUS_URL: CONSTANT.ORTHANC.STATUS_URL,
                ORTHANC_STOP_WHEN_ROUTER_SHUTDOWN: CONSTANT.ORTHANC.ORTHANC_STOP_WHEN_ROUTER_SHUTDOWN,
                ORTHANC_START_COMMAND_PATH: '',
                ORTHANC_DATA_RETENTION_DAYS: CONSTANT.ORTHANC.DATA_RETENTION_DAYS,
                TOKEN_RETRY_COUNT: CONSTANT.TOKEN_RETRY_COUNT,
                HTTP_PROXY: '',
                HTTPS_PROXY: '',
                LOCAL_DB_PATH: '',
                LOCAL_DB_RETRY_COUNT: CONSTANT.LOCAL_DB.RETRY_COUNT,
                LOCAL_DB_RETENTION_DAYS: CONSTANT.LOCAL_DB.RETENTION_DAYS,
                LOG_MAX_FILE_AGE_DAYS: CONSTANT.CONFIGURATION.LOG_MAX_FILE_AGE_DAYS,
                QUEUE_RETRY_COUNT: CONSTANT.QUEUE.RETRY_COUNT,
                QUEUE_RETENTION_DAYS: CONSTANT.QUEUE.RETENTION_DAYS,
                QUEUE_CONCURRENCY: CONSTANT.QUEUE.CONCURRENCY,
                TURN_ON_TRASHER: CONSTANT.TURN_ON_TRASHER,
            };

            fs.writeFileSync(CONFIG_FILE, JSON.stringify(defaultConfig, null, 2), 'utf-8');
            loggerService.warn(` Created default config file at ${CONFIG_FILE}. Please update it with correct values before running in production.`);
        }

        const fileContents = fs.readFileSync(CONFIG_FILE, 'utf-8');
        return JSON.parse(fileContents);

    } catch (err) {
        throw new Error(`Failed to load config from ${CONFIG_FILE}: ${err}`);
    }
}

const loadedConfig = loadConfigFile();

const ENVIRONMENT: Readonly<EnvironmentConfig> = Object.freeze({
    HL7_PORT: loadedConfig.HL7_PORT || CONSTANT.HL7.PORT,
    FHIR_PORT: loadedConfig.FHIR_PORT || CONSTANT.FHIR.PORT,
    ORTHANC_MANAGER_PORT: loadedConfig.ORTHANC_MANAGER_PORT || CONSTANT.ORTHANC.PORT,
    SERVER_API_URL: loadedConfig.SERVER_API_URL,
    SERVER_API_USERNAME: loadedConfig.SERVER_API_USERNAME,
    SERVER_API_PASSWORD: loadedConfig.SERVER_API_PASSWORD,
    ORTHANC_STATUS_URL: loadedConfig.ORTHANC_STATUS_URL,
    ORTHANC_STOP_WHEN_ROUTER_SHUTDOWN: loadedConfig.ORTHANC_STOP_WHEN_ROUTER_SHUTDOWN,
    ORTHANC_START_COMMAND_PATH: loadedConfig.ORTHANC_START_COMMAND_PATH,
    ORTHANC_DATA_RETENTION_DAYS: loadedConfig.ORTHANC_DATA_RETENTION_DAYS || CONSTANT.ORTHANC.DATA_RETENTION_DAYS,
    TOKEN_RETRY_COUNT: loadedConfig.TOKEN_RETRY_COUNT,
    ORTHANC_START_STOP_PROCESS_INTERVAL_MS: loadedConfig.ORTHANC_START_STOP_PROCESS_INTERVAL_MS || CONSTANT.ORTHANC.ORTHANC_START_STOP_PROCESS_INTERVAL_MS,
    MWL_RETRIVE_WORKLIST_PROCESS_INTERVAL_MS: loadedConfig.MWL_RETRIVE_WORKLIST_PROCESS_INTERVAL_MS || CONSTANT.ORTHANC.MWL_RETRIVE_WORKLIST_PROCESS_INTERVAL_MS,
    MWL_CLEANUP_OLD_FILES_PROCESS_INTERVAL_MS: loadedConfig.MWL_CLEANUP_OLD_FILES_PROCESS_INTERVAL_MS || CONSTANT.ORTHANC.MWL_CLEANUP_OLD_FILES_PROCESS_INTERVAL_MS,
    MWL_FILE_AGE_THRESHOLD_DAYS: loadedConfig.MWL_FILE_AGE_THRESHOLD_DAYS || CONSTANT.ORTHANC.MWL_FILE_AGE_THRESHOLD_DAYS,
    S3_UPLOAD_RETRY_COUNT: loadedConfig.S3_UPLOAD_RETRY_COUNT || CONSTANT.S3MANAGE.S3_UPLOAD_RETRY_COUNT,
    S3UPLOAD_PROCESS_INTERVAL_MS: loadedConfig.S3UPLOAD_PROCESS_INTERVAL_MS || CONSTANT.S3MANAGE.S3UPLOAD_PROCESS_INTERVAL_MS,
    S3UPLOAD_RETRY_PROCESS_INTERVAL_MS: loadedConfig.S3UPLOAD_RETRY_PROCESS_INTERVAL_MS || CONSTANT.S3MANAGE.S3UPLOAD_RETRY_PROCESS_INTERVAL_MS,
    HTTP_PROXY: loadedConfig.HTTP_PROXY,
    HTTPS_PROXY: loadedConfig.HTTPS_PROXY,
    LOCAL_DB_PATH: loadedConfig.LOCAL_DB_PATH,
    LOCAL_DB_RETRY_COUNT: loadedConfig.LOCAL_DB_RETRY_COUNT || CONSTANT.LOCAL_DB.RETRY_COUNT,
    LOG_MAX_FILE_AGE_DAYS: loadedConfig.LOG_MAX_FILE_AGE_DAYS || CONSTANT.CONFIGURATION.LOG_MAX_FILE_AGE_DAYS,
    LOCAL_DB_RETENTION_DAYS: loadedConfig.LOCAL_DB_RETENTION_DAYS || CONSTANT.LOCAL_DB.RETENTION_DAYS,
    QUEUE_RETRY_COUNT: loadedConfig.QUEUE_RETRY_COUNT || CONSTANT.QUEUE.RETRY_COUNT,
    QUEUE_RETENTION_DAYS: loadedConfig.QUEUE_RETENTION_DAYS || CONSTANT.QUEUE.RETENTION_DAYS,
    QUEUE_CONCURRENCY: loadedConfig.QUEUE_CONCURRENCY || CONSTANT.QUEUE.CONCURRENCY,
    TURN_ON_TRASHER: loadedConfig.TURN_ON_TRASHER || CONSTANT.TURN_ON_TRASHER,
});

export default ENVIRONMENT;
