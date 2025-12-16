/**
 * @file  [table-cleanup.ts]
 * @description DB clean up for tables.
 * @author Quest-Global
 */

import { loggerService } from '../../utilities';
import { getDb } from '../dbInfra/connection';
import { runWithRetry } from './run-with-retry';

export async function tableCleanup(item: any) {
    await runWithRetry(async () => {
        const db = await getDb();
        const query = `
            DELETE FROM ${item.table}
            WHERE ${item.column} < datetime('now', '-${item.days} days')
            ${item.where ? `AND ${item.where}` : ''}
            `;
        const result = await db.run(query);
        loggerService.info(`[cleanup] ${item.table}: deleted ${result.changes} rows older than ${item.days} days`);
    });
}
