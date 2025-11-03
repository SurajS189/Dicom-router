/**
 * @file  logger-init-options.model.ts
 * @description Logger Options type for incoming constructor parameters.
 * @author Quest-Global
 */

export type LoggerInitOptions = {
    host?: string;
    port?: number;
    level?: string;
    applicationName?: string;
    applicationType?: string;
};

