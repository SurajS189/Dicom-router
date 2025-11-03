/**
 * @file  logger-service.ts
 * @description Logger for handling application logs.
 * @author Quest-Global
 */

import Logger, { CONFIG } from './logger';

const loggerOptions = {
    ...CONFIG.logger,
    port: undefined,
};

const loggerService = new Logger(loggerOptions);

export default loggerService;
