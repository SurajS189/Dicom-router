/**
 * @file  [20260113042709_create_worklist.sql]
 * @description MWL functional tables
 * @author Quest-Global
 */

/**
 * @param {import('knex').Knex} knex
 */
exports.up = async function (knex) {
    await knex.schema.createTable('tb_worklist', (table) => {
        table.text('id').primary();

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
        table.text('mwl_created_at');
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
        
        table.check('mwl_created_at IS NULL OR mwl_created_at LIKE "____-__-__ __:__:__"');
        table.check('created_at LIKE "____-__-__ __:__:__"');
        table.check('updated_at LIKE "____-__-__ __:__:__"');
        table.check('is_deleted IN (0, 1)');
    });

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
