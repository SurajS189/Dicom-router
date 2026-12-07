/**
 * @file  logger.ts
 * @description Logger class service for handling application logs.
 */

import winston, { Logger as WinstonLogger, transport } from 'winston';
import path from 'path';
import os from 'os';
import { CONSTANT } from '.';
import { ENVIRONMENT } from '../configuration-manager';
import * as fsp from 'node:fs/promises';

const STARTUP_TIMESTAMP = new Date()
    .toISOString()
    .replace(/[:.]/g, '-');

const { CONFIGURATION } = CONSTANT;
const CONFIG_DIR = path.join(os.homedir(), CONSTANT.CONFIGURATION.DEFAULT_CONFIG_DIR_NAME);
const BASE_LOG_DIR = path.join(CONFIG_DIR, CONFIGURATION.LOG_DIRECTORY);
const SENSITIVE_LOG_KEY = /(?:^|[_-])(?:authorization|proxy-authorization|username|user|password|passwd|secret|credential|signature|private[_-]?key|access[_-]?token|refresh[_-]?token|id[_-]?token|token|api[_-]?key|client[_-]?secret)(?:$|[_-])/i;
const SENSITIVE_ASSIGNMENT = /(([\w.-]*[_-])?(?:authorization|proxy-authorization|username|user|password|passwd|secret|credential|signature|private[_-]?key|access[_-]?token|refresh[_-]?token|id[_-]?token|token|api[_-]?key|client[_-]?secret)["']?\s*[:=]\s*)(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|Bearer\s+[^\s,}\]&;]+|Basic\s+[^\s,}\]&;]+|[^\s,}\]&;]+)/gi;

/** Redact secrets in inspected Axios errors before either console or file transport sees them. */
function redactLogText(value: string): string {
    return value
        .replace(SENSITIVE_ASSIGNMENT, '$1[REDACTED]')
        .replace(/(https?:\/\/)[^/@\s]+:[^/@\s]+@/gi, '$1[REDACTED]@')
        .replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, '[REDACTED]')
        .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9+/=_-]+/gi, '$1 [REDACTED]');
}

const redactSensitiveFields = winston.format((info) => {
    const fields = info as Record<PropertyKey, unknown>;
    for (const key of Reflect.ownKeys(fields)) {
        const value = fields[key];
        if (typeof key === 'string' && SENSITIVE_LOG_KEY.test(key)) fields[key] = '[REDACTED]';
        else if (typeof value === 'string') fields[key] = redactLogText(value);
    }
    return info;
});

/**
 * Logger class for handling console and file logging.
 * Automatically chooses console or file transport based on whether
 * the app is packaged or not.
 */
export class Logger {
    private level: string;
    private transports: transport[];
    private winstonLogger: WinstonLogger;
    private customLogDir?: string;
    private maxFiles?: number;
    private packaged: boolean;
    private logFile?: string;

    /**
     * Creates a new Logger instance.
     *
     * @param customLogDir - Optional custom log directory. If provided,
     * logs will be saved to this directory instead of the default location.
     * @param maxFiles - Optional maximum number of log files to keep. If provided,
     * older files will be automatically deleted when this limit is exceeded.
     */
    constructor(customLogDir?: string, maxFiles?: number) {
        this.level = CONFIGURATION.DEFAULT_LOG_LEVEL;
        this.transports = [];
        this.customLogDir = customLogDir;
        this.maxFiles = maxFiles;

        const isPackaged = this.isPackagedApp();
        this.packaged = isPackaged;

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
                    redactSensitiveFields(),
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
            const baseDir = path.resolve(CONFIG_DIR);
            const logDir = this.customLogDir ? path.resolve(CONFIG_DIR, this.customLogDir) : BASE_LOG_DIR;
            // Prevent directory traversal
            if (!logDir.startsWith(baseDir)) {
                throw new Error(`Invalid log directory: ${this.customLogDir}`);
            }

            fsp.mkdir(logDir, { recursive: true }).catch((err) => {
                console.error(`Failed to create log directory ${logDir}:`, err);
            });

            this.logFile = path.join(logDir, `${STARTUP_TIMESTAMP}.log`);

            const fileTransportConfig: winston.transports.FileTransportOptions = {
                filename: this.logFile,
                level: this.level,
                handleExceptions: true,
                maxsize: ENVIRONMENT.MAX_LOG_FILE_SIZE_MB * 1024 * 1024, // 10 MB
                format: winston.format.combine(
                    redactSensitiveFields(),
                    winston.format.timestamp({
                        format: ENVIRONMENT.LOG_TIME_FORMAT,
                    }),
                    winston.format.json(),
                ),
            };

            if (this.maxFiles !== undefined) {
                fileTransportConfig.maxFiles = this.maxFiles;
            }

            this.transports.push(new winston.transports.File(fileTransportConfig));
        } catch (err) {
            console.error(`Failed to create log directory ${BASE_LOG_DIR}:`, err);
        }
    }

    /**
     * Removes log files older than 7 days from the given directory.
     *
     * @param logDirectroy - Directory path containing log files.
     */
    public async cleanupOldLogs(logDirectory: string = BASE_LOG_DIR): Promise<void> {
        try {
            const files = await fsp.readdir(logDirectory);
            const maxFileAgeDays = ENVIRONMENT.LOG_MAX_FILE_AGE_DAYS ?? CONSTANT.CONFIGURATION.LOG_MAX_FILE_AGE_DAYS;

            // Identify the current log file (skip it)
            const today = new globalThis.Date().getTime();
            const DATE_PREFIX_REGEX = /^(\d{4}-\d{2}-\d{2})/;

            const deletionTasks = files.map(async(file) => {
                const filePath = path.join(logDirectory, file);

                const match = DATE_PREFIX_REGEX.exec(file);
                if (!match) return;

                const fileDate = new Date(match[1]);
                if (isNaN(fileDate.getTime())) return;

                const ageDays = (today - fileDate.getTime()) / (1000 * 60 * 60 * 24);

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
     * Logs a startup milestone.
     *
     * Identical to `info`, except that a PACKAGED build also echoes it to the
     * console. A packaged router logs to file only, so without this an operator
     * watching the terminal sees nothing after the config prompt and cannot tell a
     * healthy start from a wedged one. Reserved for boot — routine logging must not
     * use it, or the terminal becomes the noise the file transport exists to avoid.
     *
     * @param message - The message to log.
     */
    public startup(message: string) {
        this.winstonLogger.info(message);
        if (this.packaged) {
            console.info(redactLogText(message));
        }
    }

    /**
     * Absolute path of the file this run is logging to, or undefined when logging
     * to the console. Shown at startup so an operator knows where to look.
     */
    public get logFilePath(): string | undefined {
        return this.logFile;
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

let _loggerInstance: Logger | null = null;
function getLoggerInstance(): Logger {
    if (!_loggerInstance) _loggerInstance = new Logger();
    return _loggerInstance;
}

/**
 * Lazy facade over the Logger instance, so importing this module does not build a
 * logger (and a log file) before the configuration has been read.
 *
 * Every public member of Logger must be forwarded here by hand. The object is cast
 * to Logger, so a member that is missing type-checks fine and then throws
 * "is not a function" at runtime — add to this list whenever Logger grows.
 */
const loggerService: Logger = {
    info: (message: string) => getLoggerInstance().info(message),
    warn: (message: string) => getLoggerInstance().warn(message),
    error: (message: string) => getLoggerInstance().error(message),
    startup: (message: string) => getLoggerInstance().startup(message),
    cleanupOldLogs: (dir?: string) => getLoggerInstance().cleanupOldLogs(dir),
    get logFilePath(): string | undefined {
        return getLoggerInstance().logFilePath;
    },
} as unknown as Logger;

export default loggerService;
