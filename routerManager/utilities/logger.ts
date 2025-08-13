/**
 * @file  logger.ts
 * @description Logger class service for handling application logs.
 * @author Quest-Global  
 */

import winston, { Logger as WinstonLogger, LoggerOptions, transport } from 'winston';
import path from 'path';
import CONSTANT from './constant';
import { CONFIG, ENVIRONMENT } from '../configurationManager';
import GraylogTransport from './graylog-transport';
import { LoggerInitOptions } from '../modelsManager/logger-init-options.model';

export default class Logger {
  private host: string;
  private port: number;
  private level: string;
  private applicationName: string;
  private applicationType: string;
  private transports: transport[];

  constructor(options: LoggerInitOptions = {}) {
    const rawPort = options.port ?? CONFIG.logger.port;
    const port = Number(rawPort);
    this.host = options.host ?? CONFIG.logger.host ?? '';
    this.port = port;
    this.level = options.level ?? CONFIG.logger.level ?? '';
    this.applicationName = options.applicationName ?? CONFIG.logger.applicationName ?? '';
    this.applicationType = options.applicationType ?? CONFIG.logger.applicationType ?? '';

    this.transports = [
      new winston.transports.Console({
        level: this.level,
      }),
    ];

    this.graylogTransportSetup();
  }

  /** Set up the Graylog transport */
  private graylogTransportSetup(): void {

    if (typeof ENVIRONMENT.NODE_ENV === 'string' &&
      [CONSTANT.ENV.PROD_ENV, CONSTANT.ENV.CLOUD_ENV].includes(ENVIRONMENT.NODE_ENV)) {
      const graylogOptions = {
        host: this.host,
        port: this.port,
        level: this.level,
        silent: CONFIG.logger.silent,
        handleExceptions: CONFIG.logger.handleExceptions,
        staticMeta: {
          environmentLabel: `${ENVIRONMENT.ENVIRONMENT_LABEL}-${ENVIRONMENT.ENVIRONMENT_CHANNEL}`,
          applicationType: this.applicationType,
          applicationName: this.applicationName,
        },
      };

      this.transports.push(new GraylogTransport(graylogOptions));
    }
  }

  /** Create a logger instance with the specified file path */
  public createLogger(filePath: string): WinstonLogger {
    const fileName = filePath.split(path.sep).slice(-1)[0];

    return winston.createLogger({
      format: winston.format.combine(
        winston.format.timestamp(),
        winston.format((info: any) => {
          info.level = info.level.toUpperCase();
          if (ENVIRONMENT.NODE_ENV === 'local') {
            info.message = `${info.timestamp} ${info.level} ${fileName} :: ${info.message}`;
          }
          return info;
        })(),
        ENVIRONMENT.NODE_ENV === 'local'
          ? winston.format.combine(
            winston.format.colorize({ all: true }),
            winston.format.printf(
              (info: any) => `Router - ${info.timestamp} ${info.level} ${fileName}: ${info.message}`
            )
          )
          : winston.format.json()
      ),
      transports: this.transports,
    });
  }
}
