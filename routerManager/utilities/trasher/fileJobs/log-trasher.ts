/**
 * @file  log-trasher.ts
 * @description Generates log file cleanup jobs.
 * @author Quest-Global
 */

import { ENVIRONMENT } from '../../../configuration-manager';
import { TrasherModel } from '../../../models-manager';
import loggerService from '../../logger';

export const LogsTrasherJob: TrasherModel = {
    name: 'logs_cleanup',
    schedule: ENVIRONMENT.TRASHER_CRON_SCHEDULE,

    async run() {
        loggerService.cleanupOldLogs();
    },
};
