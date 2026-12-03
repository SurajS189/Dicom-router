const { ensureColumns } = require('../migration-helpers');

/**
 * @file  [20260113043500_create_worklist_map.js]
 * @description table to map worklist to study instance (1:1 via study_instance_id)
 */

/**
 * @param {import('knex').Knex} knex
 */
exports.up = async function (knex) {
  await knex.schema.createTableIfNotExists('tb_worklist_map', (table) => {
    table.text('id').notNullable().primary();

    table.text('worklist_id')
      .notNullable();

    table.text('study_instance_id')
      .notNullable();

    table.text('updated_at')
      .notNullable()
      .defaultTo(knex.raw(`(datetime('now'))`));
  });

  await ensureColumns(knex, 'tb_worklist_map', {
    worklist_id: (table) => table.text('worklist_id'),
    study_instance_id: (table) => table.text('study_instance_id'),
    updated_at: (table) => table.text('updated_at'),
  });

  // Unique index to enforce 1:1 (study_instance_id → worklist_id)
  await knex.raw(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_tb_worklist_map_study_instance_id
    ON tb_worklist_map(study_instance_id);
  `);

  // Ensure idempotency
  await knex.raw(`
    DROP TRIGGER IF EXISTS trg_tb_worklist_map_touch_updated_at;
  `);

  // Recreate trigger (SQLite-safe pattern)
  await knex.raw(`
    CREATE TRIGGER trg_tb_worklist_map_touch_updated_at
    AFTER UPDATE ON tb_worklist_map
    FOR EACH ROW
    WHEN NEW.updated_at <= OLD.updated_at OR NEW.updated_at IS NULL
    BEGIN
      UPDATE tb_worklist_map
      SET updated_at = datetime('now')
      WHERE id = OLD.id;
    END;
  `);
};

/**
 * @param {import('knex').Knex} knex
 */
exports.down = async function (knex) {
  await knex.raw(`DROP TRIGGER IF EXISTS trg_tb_worklist_map_touch_updated_at;`);
  await knex.raw(`DROP INDEX IF EXISTS idx_tb_worklist_map_study_instance_id;`);
  await knex.schema.dropTableIfExists('tb_worklist_map');
};
