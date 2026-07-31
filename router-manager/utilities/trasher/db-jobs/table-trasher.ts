/**
 * @file  table-trasher.ts
 * @description Generates a list of database cleanup jobs based on the DB_TABLE_RETENTION configuration.
 * @author Quest-Global
 */

import { ENVIRONMENT } from '../../../configuration-manager';
import { tableCleanup } from '../../../db-manager/utilities';
import { TrasherModel } from '../../../models-manager';
import { DB_TABLE_RETENTION } from './table-trasher-config';

export function generateDbTrasherJobs(): TrasherModel[] {
    return DB_TABLE_RETENTION.map((item) => ({
        name: item.table,
        schedule: ENVIRONMENT.TRASHER_CRON_SCHEDULE,
        async run() {
            await tableCleanup(item);
        },
    }));
}
