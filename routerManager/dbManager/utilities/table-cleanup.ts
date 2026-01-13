/**
 * @file  [table-cleanup.ts]
 * @description DB clean up for tables.
 * @author Quest-Global
 */

import { loggerService } from '../../utilities';
import knex from '../knex';
import { runWithRetry } from './run-with-retry';

export async function tableCleanup(item: { table: string; column: string; days: number; where?: string }) {
    await runWithRetry(async () => {
        const queryBuilder = knex(item.table).where(item.column, '<', knex.raw(`datetime('now', ?)`, [`-${item.days} days`])) as any;

        if (item.where) {
            // If there's an additional WHERE condition, append it as raw
            queryBuilder.andWhereRaw(item.where);
        }

        const deletedCount = await queryBuilder.del();

        loggerService.info(`[cleanup] ${item.table}: deleted ${deletedCount} rows older than ${item.days} days`);
    });
}
