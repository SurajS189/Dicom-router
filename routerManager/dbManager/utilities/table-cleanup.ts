/**
 * @file  [table-cleanup.ts]
 * @description DB clean up for tables.
 * @author Quest-Global
 */

import { loggerService } from '../../utilities';
import { DB_TABLE_RETENTION } from '../../utilities/trasher/dbJobs/table-trasher-config';
import knex from '../knex';
import { runWithRetry } from './run-with-retry';

const ALLOWED_TABLES = new Set(DB_TABLE_RETENTION.map((item) => item.table));

const ALLOWED_COLUMNS = new Set(DB_TABLE_RETENTION.map((item) => item.column));

export async function tableCleanup(item: { table: string; column: string; days: number; where?: string }) {
    // Validate table
    if (!ALLOWED_TABLES.has(item.table)) {
        throw new Error(`Invalid table for cleanup: ${item.table}`);
    }

    // Validate column
    if (!ALLOWED_COLUMNS.has(item.column)) {
        throw new Error(`Invalid column for cleanup: ${item.column}`);
    }

    // Validate days
    if (!Number.isInteger(item.days) || item.days <= 0) {
        throw new Error(`Invalid retention days: ${item.days}`);
    }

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
