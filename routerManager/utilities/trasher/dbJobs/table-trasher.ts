/**
 * @file  table-trasher.ts
 * @description Generates a list of database cleanup jobs based on the DB_TABLE_RETENTION configuration.
 * @author Quest-Global
 */

import { ENVIRONMENT } from '../../../configurationManager';
import { tableCleanup } from '../../../dbManager/utilities';
import { TrasherModel } from '../../../modelsManager';
import { DB_TABLE_RETENTION } from './table-trasher-config';

export function generateDbTrasherJobs(): TrasherModel[] {
    return DB_TABLE_RETENTION.map((item) => ({
        name: item.table,
        schedule: ENVIRONMENT.TRASHER_SHEDULE_INTERVAL_MS,
        async run() {
            await tableCleanup(item);
        },
    }));
}
