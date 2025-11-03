/**
 * @file  logger.ts
 * @description Logger class service for handling application logs.
 */

import winston, { Logger as WinstonLogger, transport } from 'winston';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { LoggerInitOptions } from '../modelsManager/logger-init-options.model';
import { CONSTANT } from '.';

export const CONFIG = {
    logger: {
        level: 'info',
        logDirectory: './logs',
        applicationName: CONSTANT.CONFIGURATION.APP,
        applicationType: CONSTANT.CONFIGURATION.APP_TYPE,
        colorize: true,
        handleExceptions: true,
        maxFileAgeDays: 7,
    },
};

export default class Logger {
    private level: string;
    private transports: transport[];
    private winstonLogger: WinstonLogger;

    constructor(options: LoggerInitOptions = {}) {
        this.level = options.level ?? CONFIG.logger.level ?? 'info';
        this.transports = [];

        const isPackaged = this.isPackagedApp();

        if (isPackaged) {
            // packaged -> file logs only
            this.fileTransportSetup();
        } else {
            // non-packaged -> colorized console logs
            this.consoleTransportSetup();
        }

        this.winstonLogger = winston.createLogger({
            level: this.level,
            transports: this.transports,
        });
    }

    private isPackagedApp(): boolean {
        // process.pkg is true when bundled using pkg or similar tools
        return !!(process as any).pkg;
    }

    private consoleTransportSetup(): void {
        this.transports.push(
            new winston.transports.Console({
                level: this.level,
                handleExceptions: true,
                format: winston.format.combine(
                    winston.format.colorize({ all: true }),
                    winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
                    winston.format.printf((info) => `${info.timestamp} ${info.level}: ${info.message}`),
                ),
            }),
        );
    }

    private fileTransportSetup(): void {
        const CONFIG_DIR = path.join(os.homedir(), CONSTANT.CONFIGURATION.DEFAULT_CONFIG_DIR_NAME);
        const logDir = path.join(CONFIG_DIR, 'logs');
        if (!fs.existsSync(logDir)) {
            fs.mkdirSync(logDir, { recursive: true });
        }

        const currentDate = new Date().toISOString().split('T')[0];
        const logFilePath = path.join(logDir, `${currentDate}.log`);

        this.transports.push(
            new winston.transports.File({
                filename: logFilePath,
                level: this.level,
                handleExceptions: true,
                format: winston.format.combine(winston.format.timestamp(), winston.format.json()),
            }),
        );

        this.cleanupOldLogs(logDir);
    }

    private cleanupOldLogs(logDir: string): void {
        const files = fs.readdirSync(logDir);
        const now = Date.now();
        const week = 7 * 24 * 60 * 60 * 1000;

        files.forEach((file) => {
            const filePath = path.join(logDir, file);
            try {
                const stats = fs.statSync(filePath);
                if (now - stats.mtimeMs > week) {
                    fs.unlinkSync(filePath);
                    console.log(`Deleted old log file: ${file}`);
                }
            } catch (err) {
                console.error(`Error deleting log file ${file}:`, err);
            }
        });
    }

    public info(message: string) {
        this.winstonLogger.info(message);
    }

    public error(message: string) {
        this.winstonLogger.error(message);
    }

    public warn(message: string) {
        this.winstonLogger.warn(message);
    }
}
