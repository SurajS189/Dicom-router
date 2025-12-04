/**
 * @file  [table-cleanup.ts]
 * @description DB clean up for tables.
 * @author Quest-Global
 */

import { getDb } from '../dbInfra/connection';

export async function tableCleanup(item: any) {
    const db = await getDb();
    const query = `
        DELETE FROM ${item.table}
        WHERE ${item.column} < datetime('now', ?)
        ${item.where ? `AND ${item.where}` : ''}
    `;
    await db.run(query, [`-${item.days} days`]);
}
