/**
 * @file  log-trasher.ts
 * @description Generates log file cleanup jobs.
 * @author Quest-Global
 */

import { ENVIRONMENT } from '../../../configurationManager';
import { TrasherModel } from '../../../modelsManager';
import loggerService from '../../logger';

export const LogsTrasherJob: TrasherModel = {
    name: 'logs_cleanup',
    schedule: ENVIRONMENT.TRASHER_SHEDULE_INTERVAL_MS,

    async run() {
        loggerService.cleanupOldLogs();
    },
};
