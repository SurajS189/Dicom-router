/**
 * @file  table-trasher.ts
 * @description Generates a list of database cleanup jobs based on the DB_TABLE_RETENTION configuration.
 * @author Quest-Global
 */

import { tableCleanup } from '../../../dbManager/utilities';
import { TrasherModel } from '../../../modelsManager';
import { DB_TABLE_RETENTION } from './table-trasher-config';

export function generateDbTrasherJobs(): TrasherModel[] {
    return DB_TABLE_RETENTION.map((item) => ({
        name: item.table,
        schedule: 24 * 60 * 60 * 1000, // run every 24 hours
        async run() {
            await tableCleanup(item);
        },
    }));
}
