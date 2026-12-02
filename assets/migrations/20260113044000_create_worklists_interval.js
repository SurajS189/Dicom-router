const { ensureColumns } = require('../migration-helpers');

/**
 * @file  [20260113044000_create_worklists_interval.js]
 * @description table to store last worklists fetch timestamp
 * @author Quest Global
 */

/**
 * @param {import('knex').Knex} knex
 */
exports.up = async function (knex) {
  await knex.schema.createTableIfNotExists('worklists_interval', (table) => {
    table.text('id').notNullable().primary();
    table.text('interval_name').unique();
    table.text('last_fetched_at')
      .notNullable()
      .defaultTo(knex.raw(`(strftime('%Y-%m-%dT%H:%M:%fZ','now'))`));
    table.text('updated_at')
      .notNullable()
      .defaultTo(knex.raw(`(strftime('%Y-%m-%dT%H:%M:%fZ','now'))`));
  });

  await ensureColumns(knex, 'worklists_interval', {
    interval_name: (table) => table.text('interval_name'),
    last_fetched_at: (table) => table.text('last_fetched_at'),
    updated_at: (table) => table.text('updated_at'),
  });

  // Drop trigger if exists (idempotent)
  await knex.raw(`
    DROP TRIGGER IF EXISTS trg_worklists_interval_touch_updated_at
  `);

  // Recreate trigger
  await knex.raw(`
    CREATE TRIGGER trg_worklists_interval_touch_updated_at
    AFTER UPDATE ON worklists_interval
    FOR EACH ROW
    WHEN NEW.updated_at = OLD.updated_at
    BEGIN
      UPDATE worklists_interval
      SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
      WHERE id = OLD.id;
    END;
  `);
};

/**
 * @param {import('knex').Knex} knex
 */
exports.down = async function (knex) {
  await knex.raw(`DROP TRIGGER IF EXISTS trg_worklists_interval_touch_updated_at`);
  await knex.schema.dropTableIfExists('worklists_interval');
};
