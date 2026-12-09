/**
 * @file environment.ts
 * @description Loads application configuration from ~/.spark-dicom-router/config.json to ENVIRONMENT constant.
 * @author Quest-Global
 */

import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import CONSTANT from '../utilities/constant';
import { EnvironmentConfig } from '../models-manager';
import { CONFIGURATION_SERVICE } from '../models-manager/configuration-service.model';
import { getDefaultOrthancExportFolderPath, getDefaultOrthancStartCommandPath, getDefaultOrthancWorklistFolderPath } from './path-utils';
import { promptForConfigSelection, selectAndSavePackagedConfigFile } from './packaged-config-selector';
import { runConfigEditor } from './config-editor';
import { CommandRunner, resolveConfigSecrets } from './secret-store';

const CONFIG_DIR = path.join(os.homedir(), CONSTANT.CONFIGURATION.DEFAULT_CONFIG_DIR_NAME);
const CONFIG_FILE = path.join(CONFIG_DIR, CONSTANT.CONFIGURATION.DEFAULT_CONFIG_FILE_NAME);

/**
 * R-02: Orthanc's REST API now requires a login. The router creates a random password on first start and keeps it in
 * config.json; the same value is written into the generated Orthanc configuration and used by the router's REST client.
 */
function ensureOrthancApiCredential(configFile: string, config: Partial<EnvironmentConfig>): Partial<EnvironmentConfig> {
    if (config.ORTHANC_API_PASSWORD) {
        return config;
    }
    const updated = {
        ...config,
        ORTHANC_API_USERNAME: config.ORTHANC_API_USERNAME || 'ixc-router',
        ORTHANC_API_PASSWORD: crypto.randomBytes(24).toString('base64url'),
    };
    const tmp = `${configFile}.tmp`;
    fs.writeFileSync(tmp, `${JSON.stringify(updated, null, 2)}\n`, { encoding: 'utf-8', mode: 0o600 });
    fs.renameSync(tmp, configFile);
    console.info('Generated a credential for the Orthanc REST API and saved it in config.json.');
    return updated;
}

/**
 * Ensures the Orthanc REST password exists and can be read back, then resolves all secrets.
 * R-02 credential is generated first; R-09 protection then encrypts it and decrypts in memory only.
 * If the stored password cannot be read (Keychain item missing, or config.json copied from another
 * machine or user), a new one is generated and protected. Orthanc's config is rewritten from this
 * value on every start, so both sides stay in step.
 */
export function resolveOrthancCredential(configFile: string, config: Partial<EnvironmentConfig>, run?: CommandRunner, platform?: string): Partial<EnvironmentConfig> {
    const first = resolveConfigSecrets(configFile, ensureOrthancApiCredential(configFile, config), run, platform);
    if (first.ORTHANC_API_PASSWORD) {
        return first;
    }
    console.warn('[orthanc] The stored Orthanc API password could not be read back; generating a new one.');
    const onDisk = JSON.parse(fs.readFileSync(configFile, 'utf-8'));
    return resolveConfigSecrets(configFile, ensureOrthancApiCredential(configFile, { ...onDisk, ORTHANC_API_PASSWORD: '' }), run, platform);
}

function isPackagedApp(): boolean {
    return !!(process as any).pkg;
}

export function loadConfigFile(): Partial<EnvironmentConfig> {
    try {
        const isPackaged = isPackagedApp();

        // C during the countdown opens the editor. It may rewrite CONFIG_FILE, and the
        // read below is what the router actually boots with, so the order matters.
        if (isPackaged && fs.existsSync(CONFIG_FILE) && promptForConfigSelection()) {
            runConfigEditor(CONFIG_FILE);
        }

        if (!fs.existsSync(CONFIG_FILE)) {
            // Create default config if missing
            if (!fs.existsSync(CONFIG_DIR)) {
                fs.mkdirSync(CONFIG_DIR, { recursive: true });
            }

            const defaultConfig: Partial<EnvironmentConfig> = {
                HL7_PORT: CONSTANT.HL7.PORT,
                FHIR_PORT: CONSTANT.FHIR.PORT,
                ORTHANC_MANAGER_PORT: CONSTANT.ORTHANC.PORT,
                LABMAT_PORT: CONSTANT.LABMAT.PORT,
                LABMAT_API_KEY: '',
                ROUTER_NAME: '',
                SERVER_API_URL: CONSTANT.SERVER_API_URL,
                SERVER_API_USERNAME: '',
                SERVER_API_PASSWORD: '',
                ORTHANC_STATUS_URL: CONSTANT.ORTHANC.STATUS_URL,
                ORTHANC_STOP_WHEN_ROUTER_SHUTDOWN: CONSTANT.ORTHANC.ORTHANC_STOP_WHEN_ROUTER_SHUTDOWN,
                ORTHANC_DATA_RETENTION_DAYS: CONSTANT.ORTHANC.DATA_RETENTION_DAYS,
                REPLACE_ORTHANC_BINARY_AND_PLUGIN: CONSTANT.ORTHANC.REPLACE_ORTHANC_BINARY_AND_PLUGIN,
                REPLACE_ORTHANC_CONFIG_JSON: CONSTANT.ORTHANC.REPLACE_ORTHANC_CONFIG_JSON,
                REPLACE_ORTHANC_LUA_SCRIPT: CONSTANT.ORTHANC.REPLACE_ORTHANC_LUA_SCRIPT,
                REPLACE_ORTHANC_RUN_SCRIPT: CONSTANT.ORTHANC.REPLACE_ORTHANC_RUN_SCRIPT,
                TOKEN_RETRY_COUNT: CONSTANT.TOKEN_RETRY_COUNT,
                HTTP_PROXY: '',
                HTTPS_PROXY: '',
                LOCAL_DB_PATH: '',
                HL7_SENDING_TIMEOUT_MS: CONSTANT.HL7.SENDING_TIMEOUT_MS,
                LOCAL_DB_RETRY_COUNT: CONSTANT.LOCAL_DB.RETRY_COUNT,
                LOCAL_DB_RETENTION_DAYS: CONSTANT.LOCAL_DB.RETENTION_DAYS,
                LOG_MAX_FILE_AGE_DAYS: CONSTANT.CONFIGURATION.LOG_MAX_FILE_AGE_DAYS,
                LOG_TIME_FORMAT: CONSTANT.CONFIGURATION.LOG_TIME_FORMAT,
                QUEUE_RETRY_COUNT: CONSTANT.QUEUE.RETRY_COUNT,
                QUEUE_RETENTION_DAYS: CONSTANT.QUEUE.RETENTION_DAYS,
                QUEUE_CONCURRENCY: CONSTANT.QUEUE.CONCURRENCY,
                TURN_ON_TRASHER: CONSTANT.TRASHER.TURN_ON_TRASHER,
                TRASHER_CRON_SCHEDULE: CONSTANT.TRASHER.TRASHER_CRON_SCHEDULE,
                MAX_LOG_FILE_SIZE_MB: CONSTANT.CONFIGURATION.MAX_LOG_FILE_SIZE_MB,
                DICOM_MODALITIES: CONSTANT.ORTHANC.DICOM_MODALITIES,
                DICOM_AETITLE: CONSTANT.ORTHANC.DICOM_AETITLE,
                DICOM_PORT: CONSTANT.ORTHANC.DICOM_PORT,
                REPORT_SENDING_APPLICATION: CONSTANT.REPORTS.SENDING_APPLICATION,
                REPORT_SENDING_FACILITY: CONSTANT.REPORTS.SENDING_FACILITY,
                MWL_SOURCES: [CONSTANT.REPORTS.REPORT_DEFAULT_SOURCE],
                REPORTS_RETRIVE_PROCESS_INTERVAL_MS: CONSTANT.REPORTS.REPORTS_RETRIVE_PROCESS_INTERVAL_MS,
                CONFIGURATION_SERVICE: CONSTANT.CONFIGURATION_SERVICE as CONFIGURATION_SERVICE,
                HEALTH_CHECK_CRON_SCHEDULE: CONSTANT.ROUTER_HEALTH_CHECK.HEALTH_CHECK_CRON_SCHEDULE,
                HEALTH_CHECK_RESTART_ON_FAILURE: CONSTANT.ROUTER_HEALTH_CHECK.RESTART_ON_FAILURE,
                HEALTH_CHECK_ROUTER_FILE_PATH: CONSTANT.ROUTER_HEALTH_CHECK.ROUTER_FILE_PATH,
                HEALTH_CHECK_MAXIMUM_LOG_FILES: CONSTANT.ROUTER_HEALTH_CHECK.MAXIMUM_LOG_FILES,
                HEALTH_CHECK_RETRY_COUNT_WHEN_DOWN: CONSTANT.ROUTER_HEALTH_CHECK.RETRY_COUNT_WHEN_DOWN,
                HEALTH_CHECK_RETRY_DELAY_MS: CONSTANT.ROUTER_HEALTH_CHECK.RETRY_DELAY_MS,
            };

            if (!isPackaged) {
                fs.writeFileSync(CONFIG_FILE, JSON.stringify(defaultConfig, null, 2), 'utf-8');
                console.warn(`Created default config file at ${CONFIG_FILE}. Please update it with correct values before running in production.`);
            } else {
                selectAndSavePackagedConfigFile(CONFIG_FILE, true);
            }
        }

        const fileContents = fs.readFileSync(CONFIG_FILE, 'utf-8');
        return resolveOrthancCredential(CONFIG_FILE, JSON.parse(fileContents));
    } catch (err) {
        throw new Error(`Failed to load config from ${CONFIG_FILE}: ${err}`);
    }
}

export function getEnvironment(): Readonly<EnvironmentConfig> {
    const loadedConfig = loadConfigFile();

    return Object.freeze({
        HL7_PORT: loadedConfig.HL7_PORT ?? CONSTANT.HL7.PORT,
        ORTHANC_MANAGER_BIND_ADDRESS: loadedConfig.ORTHANC_MANAGER_BIND_ADDRESS || '127.0.0.1',
        HL7_BIND_ADDRESS: loadedConfig.HL7_BIND_ADDRESS || undefined,
        FHIR_BIND_ADDRESS: loadedConfig.FHIR_BIND_ADDRESS || undefined,
        LABMAT_BIND_ADDRESS: loadedConfig.LABMAT_BIND_ADDRESS || undefined,
        FHIR_PORT: loadedConfig.FHIR_PORT ?? CONSTANT.FHIR.PORT,
        ORTHANC_MANAGER_PORT: loadedConfig.ORTHANC_MANAGER_PORT ?? CONSTANT.ORTHANC.PORT,
        LABMAT_PORT: loadedConfig.LABMAT_PORT ?? CONSTANT.LABMAT.PORT,
        // CS sets the plain LABMAT_API_KEY; the middleware compares hashes, so derive it here.
        // LABMAT_API_KEY_HASH is still honoured for installs configured before the plain key.
        LABMAT_API_KEY_HASH: loadedConfig.LABMAT_API_KEY ? crypto.createHash('sha256').update(loadedConfig.LABMAT_API_KEY).digest('hex') : (loadedConfig.LABMAT_API_KEY_HASH ?? ''),
        MANAGER_API_KEY_HASH: loadedConfig.MANAGER_API_KEY_HASH ?? '',
        DICOM_AETITLE: loadedConfig.DICOM_AETITLE || CONSTANT.ORTHANC.DICOM_AETITLE,
        DICOM_PORT: loadedConfig.DICOM_PORT || CONSTANT.ORTHANC.DICOM_PORT,
        ROUTER_NAME: loadedConfig.ROUTER_NAME,
        SERVER_API_URL: loadedConfig.SERVER_API_URL,
        SERVER_API_USERNAME: loadedConfig.SERVER_API_USERNAME,
        SERVER_API_PASSWORD: loadedConfig.SERVER_API_PASSWORD,
        ORTHANC_STATUS_URL: loadedConfig.ORTHANC_STATUS_URL,
        ORTHANC_API_USERNAME: loadedConfig.ORTHANC_API_USERNAME,
        ORTHANC_API_PASSWORD: loadedConfig.ORTHANC_API_PASSWORD,
        ORTHANC_STOP_WHEN_ROUTER_SHUTDOWN: loadedConfig.ORTHANC_STOP_WHEN_ROUTER_SHUTDOWN ?? CONSTANT.ORTHANC.ORTHANC_STOP_WHEN_ROUTER_SHUTDOWN,
        ORTHANC_START_COMMAND_PATH: loadedConfig.ORTHANC_START_COMMAND_PATH || getDefaultOrthancStartCommandPath(),
        ORTHANC_EXPORT_FOLDER_PATH: loadedConfig.ORTHANC_EXPORT_FOLDER_PATH || getDefaultOrthancExportFolderPath(),
        ORTHANC_DATA_RETENTION_DAYS: loadedConfig.ORTHANC_DATA_RETENTION_DAYS || CONSTANT.ORTHANC.DATA_RETENTION_DAYS,
        DICOM_MODALITIES: loadedConfig.DICOM_MODALITIES,
        REPLACE_ORTHANC_CONFIG_JSON: loadedConfig.REPLACE_ORTHANC_CONFIG_JSON || CONSTANT.ORTHANC.REPLACE_ORTHANC_CONFIG_JSON,
        REPLACE_ORTHANC_BINARY_AND_PLUGIN: loadedConfig.REPLACE_ORTHANC_BINARY_AND_PLUGIN || CONSTANT.ORTHANC.REPLACE_ORTHANC_BINARY_AND_PLUGIN,
        REPLACE_ORTHANC_LUA_SCRIPT: loadedConfig.REPLACE_ORTHANC_LUA_SCRIPT || CONSTANT.ORTHANC.REPLACE_ORTHANC_LUA_SCRIPT,
        REPLACE_ORTHANC_RUN_SCRIPT: loadedConfig.REPLACE_ORTHANC_RUN_SCRIPT || CONSTANT.ORTHANC.REPLACE_ORTHANC_RUN_SCRIPT,
        TOKEN_RETRY_COUNT: loadedConfig.TOKEN_RETRY_COUNT ?? CONSTANT.TOKEN_RETRY_COUNT,
        ORTHANC_WORKLIST_FOLDER_PATH: loadedConfig.ORTHANC_WORKLIST_FOLDER_PATH || getDefaultOrthancWorklistFolderPath(),
        ORTHANC_START_STOP_PROCESS_INTERVAL_MS: loadedConfig.ORTHANC_START_STOP_PROCESS_INTERVAL_MS || CONSTANT.ORTHANC.ORTHANC_START_STOP_PROCESS_INTERVAL_MS,
        MWL_RETRIVE_WORKLIST_PROCESS_INTERVAL_MS: loadedConfig.MWL_RETRIVE_WORKLIST_PROCESS_INTERVAL_MS || CONSTANT.ORTHANC.MWL_RETRIVE_WORKLIST_PROCESS_INTERVAL_MS,
        HL7_SENDING_TIMEOUT_MS: loadedConfig.HL7_SENDING_TIMEOUT_MS || CONSTANT.HL7.SENDING_TIMEOUT_MS,
        REPORT_SENDING_APPLICATION: loadedConfig.REPORT_SENDING_APPLICATION || CONSTANT.REPORTS.SENDING_APPLICATION,
        REPORT_SENDING_FACILITY: loadedConfig.REPORT_SENDING_FACILITY || CONSTANT.REPORTS.SENDING_FACILITY,
        REPORT_DEFAULT_SOURCE: loadedConfig.REPORT_DEFAULT_SOURCE || CONSTANT.REPORTS.REPORT_DEFAULT_SOURCE,
        MWL_SOURCES: loadedConfig.MWL_SOURCES,
        REPORTS_RETRIVE_PROCESS_INTERVAL_MS: loadedConfig.REPORTS_RETRIVE_PROCESS_INTERVAL_MS || CONSTANT.REPORTS.REPORTS_RETRIVE_PROCESS_INTERVAL_MS,
        CONFIGURATION_SERVICE: loadedConfig.CONFIGURATION_SERVICE as CONFIGURATION_SERVICE,
        REPORT_FETCH_INTERVAL_NAME: loadedConfig.REPORT_FETCH_INTERVAL_NAME || CONSTANT.REPORTS.REPORT_FETCH_INTERVAL_NAME,
        DEBUG_WORKLISTS_FETCH: loadedConfig.DEBUG_WORKLISTS_FETCH ?? CONSTANT.WORKLISTS.DEBUG_WORKLISTS_FETCH,
        DEBUG_WORKLISTS_FETCH_FROM: loadedConfig.DEBUG_WORKLISTS_FETCH_FROM || CONSTANT.WORKLISTS.DEBUG_WORKLISTS_FETCH_FROM,
        DEBUG_WORKLISTS_FETCH_TO: loadedConfig.DEBUG_WORKLISTS_FETCH_TO || CONSTANT.WORKLISTS.DEBUG_WORKLISTS_FETCH_TO,
        WORKLISTS_FETCH_INTERVAL_NAME: loadedConfig.WORKLISTS_FETCH_INTERVAL_NAME || CONSTANT.WORKLISTS.WORKLISTS_FETCH_INTERVAL_NAME,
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
        LOG_TIME_FORMAT: loadedConfig.LOG_TIME_FORMAT || CONSTANT.CONFIGURATION.LOG_TIME_FORMAT,
        LOCAL_DB_RETENTION_DAYS: loadedConfig.LOCAL_DB_RETENTION_DAYS || CONSTANT.LOCAL_DB.RETENTION_DAYS,
        QUEUE_RETRY_COUNT: loadedConfig.QUEUE_RETRY_COUNT || CONSTANT.QUEUE.RETRY_COUNT,
        QUEUE_RETENTION_DAYS: loadedConfig.QUEUE_RETENTION_DAYS || CONSTANT.QUEUE.RETENTION_DAYS,
        QUEUE_CONCURRENCY: loadedConfig.QUEUE_CONCURRENCY || CONSTANT.QUEUE.CONCURRENCY,
        TURN_ON_TRASHER: loadedConfig.TURN_ON_TRASHER ?? CONSTANT.TRASHER.TURN_ON_TRASHER,
        TRASHER_CRON_SCHEDULE: loadedConfig.TRASHER_CRON_SCHEDULE || CONSTANT.TRASHER.TRASHER_CRON_SCHEDULE,
        MAX_LOG_FILE_SIZE_MB: loadedConfig.MAX_LOG_FILE_SIZE_MB || CONSTANT.CONFIGURATION.MAX_LOG_FILE_SIZE_MB,
        HEALTH_CHECK_CRON_SCHEDULE: loadedConfig.HEALTH_CHECK_CRON_SCHEDULE || CONSTANT.ROUTER_HEALTH_CHECK.HEALTH_CHECK_CRON_SCHEDULE,
        HEALTH_CHECK_RESTART_ON_FAILURE: loadedConfig.HEALTH_CHECK_RESTART_ON_FAILURE ?? CONSTANT.ROUTER_HEALTH_CHECK.RESTART_ON_FAILURE,
        HEALTH_CHECK_ROUTER_FILE_PATH: loadedConfig.HEALTH_CHECK_ROUTER_FILE_PATH || CONSTANT.ROUTER_HEALTH_CHECK.ROUTER_FILE_PATH,
        HEALTH_CHECK_MAXIMUM_LOG_FILES: loadedConfig.HEALTH_CHECK_MAXIMUM_LOG_FILES || CONSTANT.ROUTER_HEALTH_CHECK.MAXIMUM_LOG_FILES,
        HEALTH_CHECK_RETRY_COUNT_WHEN_DOWN: loadedConfig.HEALTH_CHECK_RETRY_COUNT_WHEN_DOWN || CONSTANT.ROUTER_HEALTH_CHECK.RETRY_COUNT_WHEN_DOWN,
        HEALTH_CHECK_RETRY_DELAY_MS: loadedConfig.HEALTH_CHECK_RETRY_DELAY_MS || CONSTANT.ROUTER_HEALTH_CHECK.RETRY_DELAY_MS,
        RADIO_DB_HOST: loadedConfig.RADIO_DB_HOST,
        RADIO_DB_PORT: loadedConfig.RADIO_DB_PORT ?? 1433,
        RADIO_DB_USER: loadedConfig.RADIO_DB_USER,
        RADIO_DB_PASSWORD: loadedConfig.RADIO_DB_PASSWORD,
        RADIO_DB_NAME: loadedConfig.RADIO_DB_NAME,
        RADIO_START_FROM: loadedConfig.RADIO_START_FROM,
        RADIO_POLL_INTERVAL_MS: loadedConfig.RADIO_POLL_INTERVAL_MS ?? CONSTANT.RADIO.POLL_INTERVAL_MS,
        RADIO_WINDOW_SLACK_MINUTES: loadedConfig.RADIO_WINDOW_SLACK_MINUTES ?? CONSTANT.RADIO.WINDOW_SLACK_MINUTES,
    });
}
