/**
 * @file  [table-cleanup.ts]
 * @description DB clean up for tables.
 * @author Quest-Global
 */

import { getDb } from '../dbInfra/connection';
import { runWithRetry } from './run-with-retry';

export async function tableCleanup(item: any) {
    await runWithRetry(async () => {
        const db = await getDb();
        const query = `
            DELETE FROM ${item.table}
            WHERE ${item.column} < datetime('now', ?)
            ${item.where ? `AND ${item.where}` : ''}
        `;
        await db.run(query, [`-${item.days} days`]);
    });
}
