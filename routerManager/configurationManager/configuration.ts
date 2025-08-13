/**
 * @file  configuration.ts
 * @description Defines global application configuration variables.
 * @author Quest-Global
 */

import ENVIRONMENT from './environment.js';

const CONFIG = {
  logger: {
    host: ENVIRONMENT.LOGGER.ENVIRONMENT_APP_GRAYLOG_SERVER,
    port: ENVIRONMENT.LOGGER.ENVIRONMENT_APP_GRAYLOG_PORT,
    level: ENVIRONMENT.LOGGER.ENVIRONMENT_SERVICE_GRAYLOG_LEVEL,
    applicationName: ENVIRONMENT.LOGGER.ENVIRONMENT_SERVICE_GRAYLOG_APP_NAME,
    applicationType: ENVIRONMENT.LOGGER.ENVIRONMENT_SERVICE_GRAYLOG_APP_TYPE,
    colorize: true,
    silent: false,
    handleExceptions: false,
    bufferSize: 1400,
  }
};

export default CONFIG;
