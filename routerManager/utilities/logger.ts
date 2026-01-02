/**
 * @file  logger.ts
 * @description Logger class service for handling application logs.
 */

import winston, { Logger as WinstonLogger, transport } from 'winston';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { CONSTANT } from '.';
import { ENVIRONMENT } from '../configurationManager';
import * as fsp from 'node:fs/promises';

const { CONFIGURATION } = CONSTANT;
const CONFIG_DIR = path.join(os.homedir(), CONSTANT.CONFIGURATION.DEFAULT_CONFIG_DIR_NAME);
const logDir = path.join(CONFIG_DIR, CONFIGURATION.LOG_DIRECTORY);

/**
 * Logger class for handling console and file logging.
 * Automatically chooses console or file transport based on whether
 * the app is packaged or not.
 */
export class Logger {
    private level: string;
    private transports: transport[];
    private winstonLogger: WinstonLogger;

    /**
     * Creates a new Logger instance.
     */
    constructor() {
        this.level = CONFIGURATION.DEFAULT_LOG_LEVEL;
        this.transports = [];

        const isPackaged = this.isPackagedApp();

        if (isPackaged) {
            // packaged, file logs only
            this.fileTransportSetup();
        } else {
            // non-packaged, colorized console logs
            this.consoleTransportSetup();
        }

        this.winstonLogger = winston.createLogger({
            level: this.level,
            transports: this.transports,
        });
    }

    /**
     * Detects whether the application is running in a packaged environment.
     * Uses `process.pkg` flag available when bundled with `pkg`.
     *
     * @returns True if the app is packaged; false otherwise.
     */
    private isPackagedApp(): boolean {
        return !!(process as any).pkg;
    }

    /**
     * Sets up a colorized console-based transport for development or non-packaged environments.
     * Includes timestamps and colorized log levels for readability.
     */
    private consoleTransportSetup(): void {
        this.transports.push(
            new winston.transports.Console({
                level: this.level,
                handleExceptions: true,
                format: winston.format.combine(
                    winston.format.colorize({ all: true }),
                    winston.format.timestamp({ format: ENVIRONMENT.LOG_TIME_FORMAT }),
                    winston.format.printf((info) => `${info.timestamp} ${info.level}: ${info.message}`),
                ),
            }),
        );
    }

    /**
     * Sets up a file-based transport for packaged (production) environments.
     * Creates a daily log file and performs automatic cleanup of logs older than 7 days.
     */
    private fileTransportSetup(): void {
        try {
            if (!fs.existsSync(logDir)) {
                fs.mkdirSync(logDir, { recursive: true });
            }

            const currentDate = new Date().toISOString().split('T')[0];
            const logFilePath = path.join(logDir, `${currentDate}.log`);
            const timestampFormat = winston.format.timestamp({
                format: ENVIRONMENT.LOG_TIME_FORMAT,
            });
            this.transports.push(
                new winston.transports.File({
                    filename: logFilePath,
                    level: this.level,
                    handleExceptions: true,
                    format: winston.format.combine(timestampFormat, winston.format.json()),
                }),
            );
        } catch (err) {
            console.error(`Failed to create log directory ${logDir}:`, err);
        }
    }

    /**
     * Removes log files older than 7 days from the given directory.
     *
     * @param logDirectroy - Directory path containing log files.
     */
    public async cleanupOldLogs(logDirectory: string = logDir): Promise<void> {
        try {
            const files = await fsp.readdir(logDirectory);
            const maxFileAgeDays = ENVIRONMENT.LOG_MAX_FILE_AGE_DAYS ?? CONSTANT.CONFIGURATION.LOG_MAX_FILE_AGE_DAYS;

            // Identify the current log file (skip it)
            const today = new Date();
            const yyyy = today.getFullYear();
            const mm = String(today.getMonth() + 1).padStart(2, '0');
            const dd = String(today.getDate()).padStart(2, '0');

            const currentLogFile = `${yyyy}-${mm}-${dd}.log`;

            const deletionTasks = files.map(async (file) => {
                const filePath = path.join(logDirectory, file);

                // Skip the current active log file
                if (file === currentLogFile) {
                    return;
                }

                // Extract date from file name (assuming YYYY-MM-DD.log)
                const baseName = path.basename(file, path.extname(file)); // remove extension

                const match = /^(\d{4}-\d{2}-\d{2})\.log$/.exec(file);
                if (!match) return;
                
                const fileDate = new Date(baseName);
                if (isNaN(fileDate.getTime())) {
                    return;
                }

                const ageMs = today.getTime() - fileDate.getTime();
                const ageDays = ageMs / (1000 * 60 * 60 * 24);

                if (ageDays > maxFileAgeDays) {
                    try {
                        await fsp.unlink(filePath);
                        console.log(`[clean-up] Deleted old log file: ${file}`);
                    } catch (err) {
                        console.error(`Failed to delete log file ${file}:`, err);
                    }
                }
            });

            await Promise.allSettled(deletionTasks);
        } catch (err) {
            console.error(`Failed to access log directory ${logDirectory}:`, err);
        }
    }

    /**
     * Logs an informational message.
     *
     * @param message - The message to log.
     */
    public info(message: string) {
        this.winstonLogger.info(message);
    }

    /**
     * Logs an error message.
     *
     * @param message - The message to log.
     */
    public error(message: string) {
        this.winstonLogger.error(message);
    }

    /**
     * Logs a warning message.
     *
     * @param message - The message to log.
     */
    public warn(message: string) {
        this.winstonLogger.warn(message);
    }
}

const loggerService = new Logger();
export default loggerService;
