/**
 * @file radio-written-files.ts
 * @description The files the router has written to Radio folders. A new report version may
 *              replace only these; a file the router did not write is left alone.
 */
import type { Knex } from 'knex';
import knexApp from '../db-manager/knex';

const TABLE = 'tb_radio_written_file';

/** Store bound to the given database. Tests pass an in-memory database. */
export function createWrittenFiles(db: Knex) {
    return {
        async recordWrittenFile(file: string): Promise<void> {
            await db(TABLE).insert({ path: file }).onConflict('path').merge({ written_at: db.fn.now() });
        },
        async wasWrittenByRouter(file: string): Promise<boolean> {
            return Boolean(await db(TABLE).where({ path: file }).first('path'));
        },
    };
}

export const writtenFiles = createWrittenFiles(knexApp);
