/**
 * @file  [table-cleanup.ts]
 * @description DB clean up for tables.
 * @author Quest-Global
 */

import { loggerService } from '../../utilities';
import { DB_TABLE_RETENTION } from '../../utilities/trasher/db-jobs/table-trasher-config';
import knex from '../knex';
import { runWithRetry } from './run-with-retry';

const TABLE_COLUMN_MAP = new Map<string, Set<string>>();

for (const item of DB_TABLE_RETENTION) {
    if (!TABLE_COLUMN_MAP.has(item.table)) {
        TABLE_COLUMN_MAP.set(item.table, new Set());
    }
    TABLE_COLUMN_MAP.get(item.table)!.add(item.column);
}

export async function tableCleanup(item: { table: string; column: string; days: number }) {
    const allowedColumns = TABLE_COLUMN_MAP.get(item.table);

    if (!allowedColumns) {
        throw new Error(`Invalid table for cleanup: ${item.table}`);
    }

    if (!allowedColumns.has(item.column)) {
        throw new Error(`Invalid column '${item.column}' for table '${item.table}'`);
    }

    // Validate days
    if (!Number.isInteger(item.days) || item.days <= 0) {
        throw new Error(`Invalid retention days: ${item.days}`);
    }

    await runWithRetry(async() => {
        const queryBuilder = knex(item.table).where(item.column, '<', knex.raw(`datetime('now', ?)`, [`-${item.days} days`])) as any;

        const deletedCount = await queryBuilder.del();

        loggerService.info(`[cleanup] ${item.table}: deleted ${deletedCount} rows older than ${item.days} days`);
    });
}
