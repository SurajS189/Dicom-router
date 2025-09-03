/**
 * @file environment.ts
 * @description Loads application configuration from ~/.spark-dicom-router/config.json to ENVIRONMENT constant.
 * @author YourName
 */

import fs from 'fs';
import os from 'os';
import path from 'path';

import { EnvironmentConfig } from "../modelsManager/environment-config.model";
import { CONSTANT } from '../utilities';

const CONFIG_DIR = path.join(os.homedir(), '.spark-dicom-router');
const CONFIG_FILE = path.join(CONFIG_DIR, 'config.json');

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
        ORTHANC_WORKLIST_PATH: '',
        ORTHANC_START_COMMAND_PATH: '',
        TOKEN_RETRY_COUNT: '3'
      };

      fs.writeFileSync(CONFIG_FILE, JSON.stringify(defaultConfig, null, 2), 'utf-8');
      console.log(`Created default config file at ${CONFIG_FILE}. Please update it.`);
      process.exit(1);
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
  ORTHANC_WORKLIST_PATH: loadedConfig.ORTHANC_WORKLIST_PATH,
  TOKEN_RETRY_COUNT: loadedConfig.TOKEN_RETRY_COUNT,
});

export default ENVIRONMENT;
