/**
 * @file  log-trasher.ts
 * @description Generates log file cleanup jobs.
 * @author Quest-Global
 */

import { TrasherModel } from '../../../modelsManager';
import loggerService from '../../logger';

export const LogsTrasherJob: TrasherModel = {
    name: 'logs_cleanup',
    schedule: 24 * 60 * 60 * 1000, // run every 24 hours

    async run() {
        loggerService.cleanupOldLogs();
    },
};
