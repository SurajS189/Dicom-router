const { ensureColumns } = require('../migration-helpers');

/**
 * @file  [20260113042118_create_visit.sql]
 * @description table for visit
 * @author Quest-Global
 */

/**
 * @param {import('knex').Knex} knex
 */
exports.up = async function (knex) {
    await knex.schema.createTableIfNotExists('tb_visit', (table) => {
        table.text('id').notNullable().primary();
        table.text('status');
        table.text('patient_id');
        table.text('innovxcare_id');
        table.text('external_id');
        table.boolean('is_active').notNullable().defaultTo(true);
        table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
        table.timestamp('updated_at').notNullable().defaultTo(knex.fn.now());

        // CHECK constraints
        table.check('length(status) <= 10');

        // Foreign key
        table.foreign('patient_id').references('id').inTable('tb_patient').onDelete('CASCADE');
    });

    // Adopt pre-ledger visit tables without deleting rows or assuming their
    // historical optional columns match the current model.
    await ensureColumns(knex, 'tb_visit', {
        status: (table) => table.text('status'),
        patient_id: (table) => table.text('patient_id'),
        innovxcare_id: (table) => table.text('innovxcare_id'),
        external_id: (table) => table.text('external_id'),
        is_active: (table) => table.boolean('is_active'),
        created_at: (table) => table.timestamp('created_at'),
        updated_at: (table) => table.timestamp('updated_at'),
    });
    await knex('tb_visit').whereNull('is_active').update({ is_active: true });

    // Indexes
    await knex.raw(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_tb_visit_innovxcare_id
    ON tb_visit(innovxcare_id)
    WHERE innovxcare_id IS NOT NULL
  `);

    await knex.raw(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_tb_visit_unique_external_id
    ON tb_visit(external_id)
    WHERE external_id IS NOT NULL
  `);

    await knex.raw(`
    CREATE INDEX IF NOT EXISTS idx_tb_visit_created_at
    ON tb_visit(created_at)
  `);

    // Trigger to auto-update updated_at
    await knex.raw(`
    DROP TRIGGER IF EXISTS trg_tb_visit_touch_updated_at
  `);

    await knex.raw(`
    CREATE TRIGGER trg_tb_visit_touch_updated_at
    AFTER UPDATE ON tb_visit
    FOR EACH ROW
    WHEN NEW.updated_at = OLD.updated_at
    BEGIN
      UPDATE tb_visit
      SET updated_at = CURRENT_TIMESTAMP
      WHERE id = OLD.id;
    END
  `);
};
/**
 * @param {import('knex').Knex} knex
 */
exports.down = async function (knex) {
    await knex.raw(`DROP TRIGGER IF EXISTS trg_tb_visit_touch_updated_at`);
    await knex.schema.dropTableIfExists('tb_visit');
};
