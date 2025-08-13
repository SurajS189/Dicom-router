/**
 * @file  logger-service.ts
 * @description Logger for handling application logs.
 * @author Quest-Global  
 */

import { CONFIG } from '../configurationManager';
import CONSTANT from './constant';
import Logger from './logger';

declare module './logger' {
  interface Logger {
    isLogLevelLessThanError(): boolean;
  }
}

(Logger.prototype as any).isLogLevelLessThanError = function (): boolean {
  return Object.values(CONSTANT.GRAY_LOG2_DEBUG_LEVEL).includes(this.level);
};

const loggerOptions = {
  ...CONFIG.logger,
  port: CONFIG.logger.port ? Number(CONFIG.logger.port) : undefined
};

let loggerService = new Logger(loggerOptions);

export default loggerService;
