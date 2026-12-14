const { ensureColumns } = require('../migration-helpers');

/**
 * @file  [20260113042709_create_worklist.sql]
 * @description MWL functional tables
 * @author Quest-Global
 */

/**
 * @param {import('knex').Knex} knex
 */
exports.up = async function (knex) {
    await knex.schema.createTableIfNotExists('tb_worklist', (table) => {
        table.text('id').notNullable().primary();

        table.text('patient_name');
        table.text('patient_id');
        table.text('patient_age');
        table.text('patient_sex');
        table.text('study_date');
        table.text('study_number');
        table.text('study_description');
        table.text('modality');
        table.text('anatomy');
        table.text('reporting_doctor');
        table.text('institution_name');
        table.text('pacs_sync_status');
        table.text('study_uuid');
        table.text('source');
        table.text('transfer_status');
        table.text('visit_id');
        table.text('router_id');
        table.text('innovxcare_id');
        table.text('external_id');

        table.boolean('mwl_created').notNullable().defaultTo(0);
        table.timestamp('mwl_created_at').nullable();
        table.integer('retry_count').notNullable().defaultTo(0);
        table.text('last_error');
        table.boolean('is_deleted').notNullable().defaultTo(0);

        table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
        table.timestamp('updated_at').notNullable().defaultTo(knex.fn.now());

        // CHECK constraints
        table.check('length(patient_name) <= 100');
        table.check('length(study_number) <= 255');
        table.check('length(study_description) <= 1024');
        table.check('length(modality) <= 100');
        table.check('length(anatomy) <= 250');
        table.check('length(reporting_doctor) <= 100');
        table.check('length(institution_name) <= 100');
        table.check('length(pacs_sync_status) <= 10');
        table.check('length(study_uuid) <= 150');
        table.check('length(source) <= 100');
        table.check('length(transfer_status) <= 20');
        
        table.check('is_deleted IN (0, 1)');
    });

    // Databases from older router builds contain a compatible but incomplete
    // worklist table. Add missing columns in place; never recreate its rows.
    await ensureColumns(knex, 'tb_worklist', {
        patient_name: (table) => table.text('patient_name'),
        patient_id: (table) => table.text('patient_id'),
        patient_age: (table) => table.text('patient_age'),
        patient_sex: (table) => table.text('patient_sex'),
        study_date: (table) => table.text('study_date'),
        study_number: (table) => table.text('study_number'),
        study_description: (table) => table.text('study_description'),
        modality: (table) => table.text('modality'),
        anatomy: (table) => table.text('anatomy'),
        reporting_doctor: (table) => table.text('reporting_doctor'),
        institution_name: (table) => table.text('institution_name'),
        pacs_sync_status: (table) => table.text('pacs_sync_status'),
        study_uuid: (table) => table.text('study_uuid'),
        source: (table) => table.text('source'),
        transfer_status: (table) => table.text('transfer_status'),
        visit_id: (table) => table.text('visit_id'),
        router_id: (table) => table.text('router_id'),
        innovxcare_id: (table) => table.text('innovxcare_id'),
        external_id: (table) => table.text('external_id'),
        mwl_created: (table) => table.boolean('mwl_created'),
        mwl_created_at: (table) => table.timestamp('mwl_created_at'),
        retry_count: (table) => table.integer('retry_count'),
        last_error: (table) => table.text('last_error'),
        is_deleted: (table) => table.boolean('is_deleted'),
        created_at: (table) => table.timestamp('created_at'),
        updated_at: (table) => table.timestamp('updated_at'),
    });
    await knex('tb_worklist').whereNull('mwl_created').update({ mwl_created: false });
    await knex('tb_worklist').whereNull('retry_count').update({ retry_count: 0 });
    await knex('tb_worklist').whereNull('is_deleted').update({ is_deleted: false });

    // Indexes
    await knex.raw(`
      CREATE INDEX IF NOT EXISTS idx_worklist_status
      ON tb_worklist(pacs_sync_status)
    `);

    await knex.raw(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_worklist_innovxcare_id
      ON tb_worklist(innovxcare_id)
      WHERE innovxcare_id IS NOT NULL
    `);

    await knex.raw(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_tb_worklist_unique_external_id
      ON tb_worklist(external_id)
      WHERE external_id IS NOT NULL
    `);

    await knex.raw(`
      CREATE INDEX IF NOT EXISTS idx_tb_worklist_created_at
      ON tb_worklist(created_at)
    `);

    // Trigger to auto-update updated_at
    await knex.raw(`
      DROP TRIGGER IF EXISTS trg_tb_worklist_touch_updated_at
    `);

    await knex.raw(`
      CREATE TRIGGER trg_tb_worklist_touch_updated_at
      AFTER UPDATE ON tb_worklist
      FOR EACH ROW
      WHEN NEW.updated_at <= OLD.updated_at OR NEW.updated_at IS NULL
      BEGIN
        UPDATE tb_worklist
        SET updated_at = CURRENT_TIMESTAMP
        WHERE id = OLD.id;
      END
    `);
};
/**
 * @param {import('knex').Knex} knex
 */
exports.down = async function (knex) {
    await knex.raw(`DROP TRIGGER IF EXISTS trg_tb_worklist_touch_updated_at`);
    await knex.schema.dropTableIfExists('tb_worklist');
};
