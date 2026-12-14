/**
 * Helpers for adopting older router SQLite databases whose tables predate the
 * Knex migration ledger. Existing rows are kept; newly required legacy columns
 * are added as nullable so SQLite can alter tables without rewriting values.
 */
exports.ensureColumns = async function ensureColumns(knex, tableName, columns) {
    if (!await knex.schema.hasTable(tableName)) return;

    for (const [columnName, addColumn] of Object.entries(columns)) {
        if (await knex.schema.hasColumn(tableName, columnName)) continue;
        await knex.schema.alterTable(tableName, (table) => addColumn(table));
    }
};
