const { ensureColumns } = require('../migration-helpers');

/**
 * @file  [20260113043000_create_report_interval.js]
 * @description table to store last report fetch timestamp
 * @author Quest Global
 */

/**
 * @param {import('knex').Knex} knex
 */
exports.up = async function (knex) {
  await knex.schema.createTableIfNotExists('report_interval', (table) => {
    table.text('id').notNullable().primary();
    table.text('interval_name').notNullable().unique();
    table.timestamp('last_fetched_at')
      .notNullable()
      .defaultTo(knex.raw(`(strftime('%Y-%m-%dT%H:%M:%fZ','now'))`));
    table.timestamp('updated_at')
      .notNullable()
      .defaultTo(knex.raw(`(strftime('%Y-%m-%dT%H:%M:%fZ','now'))`));
  });

  await ensureColumns(knex, 'report_interval', {
    interval_name: (table) => table.text('interval_name'),
    last_fetched_at: (table) => table.timestamp('last_fetched_at'),
    updated_at: (table) => table.timestamp('updated_at'),
  });

  // Drop trigger if exists (idempotent behavior)
  await knex.raw(`
    DROP TRIGGER IF EXISTS trg_report_fetch_interval_touch_updated_at
  `);

  // Recreate trigger
  await knex.raw(`
    CREATE TRIGGER trg_report_fetch_interval_touch_updated_at
    AFTER UPDATE ON report_interval
    FOR EACH ROW
    WHEN NEW.updated_at = OLD.updated_at
    BEGIN
      UPDATE report_interval
      SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
      WHERE id = OLD.id;
    END;
  `);
};
/**
 * @param {import('knex').Knex} knex
 */
exports.down = async function (knex) {
  await knex.raw(`DROP TRIGGER IF EXISTS trg_report_fetch_interval_touch_updated_at`);
  await knex.schema.dropTableIfExists('report_interval');
};
