/**
 * @file  [20260831093000_widen_worklist_pacs_sync_status_check.sql]
 * @description Widens the pacs_sync_status CHECK on tb_worklist from 10 to 20
 *              characters. The original limit could not hold 'NOT_STARTED'
 *              (11 chars), the value written by the worklist fetch and by
 *              CONSTANT.PACS_SYNC_STATUS, so every bulk insert failed with
 *              SQLITE_CONSTRAINT. SQLite cannot alter a CHECK in place, so the
 *              table is rebuilt and its indexes and trigger are recreated.
 * @author Quest-Global
 */

const PACS_SYNC_STATUS_LENGTH = { up: 20, down: 10 };

/**
 * Rebuilds tb_worklist with the given pacs_sync_status length limit,
 * preserving all existing rows.
 *
 * @param {import('knex').Knex} knex
 * @param {number} pacsSyncStatusLength
 */
async function rebuildWorklistTable(knex, pacsSyncStatusLength) {
    await knex.schema.createTable('tb_worklist_rebuild', (table) => {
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
        table.check(`length(pacs_sync_status) <= ${pacsSyncStatusLength}`);
        table.check('length(study_uuid) <= 150');
        table.check('length(source) <= 100');
        table.check('length(transfer_status) <= 20');

        table.check('is_deleted IN (0, 1)');
    });

    // Copy existing rows over. Dropping the old table takes its indexes and
    // trigger with it, so both are recreated below.
    // Spell out the columns so legacy tables that gained compatibility columns
    // in a different order can be copied without shifting patient/worklist data.
    await knex.raw(`
      INSERT INTO tb_worklist_rebuild (
        id, patient_name, patient_id, patient_age, patient_sex, study_date,
        study_number, study_description, modality, anatomy, reporting_doctor,
        institution_name, pacs_sync_status, study_uuid, source, transfer_status,
        visit_id, router_id, innovxcare_id, external_id, mwl_created,
        mwl_created_at, retry_count, last_error, is_deleted, created_at, updated_at
      )
      SELECT
        id, patient_name, patient_id, patient_age, patient_sex, study_date,
        study_number, study_description, modality, anatomy, reporting_doctor,
        institution_name, pacs_sync_status, study_uuid, source, transfer_status,
        visit_id, router_id, innovxcare_id, external_id, mwl_created,
        mwl_created_at, retry_count, last_error, is_deleted, created_at, updated_at
      FROM tb_worklist
    `);

    await knex.raw(`DROP TRIGGER IF EXISTS trg_tb_worklist_touch_updated_at`);
    await knex.schema.dropTable('tb_worklist');
    await knex.schema.renameTable('tb_worklist_rebuild', 'tb_worklist');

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
}

/**
 * @param {import('knex').Knex} knex
 */
exports.up = async function (knex) {
    await rebuildWorklistTable(knex, PACS_SYNC_STATUS_LENGTH.up);
};

/**
 * @param {import('knex').Knex} knex
 */
exports.down = async function (knex) {
    // Rows whose status no longer fits the narrower limit would fail the copy.
    await knex('tb_worklist')
        .whereRaw(`length(pacs_sync_status) > ${PACS_SYNC_STATUS_LENGTH.down}`)
        .update({ pacs_sync_status: null });

    await rebuildWorklistTable(knex, PACS_SYNC_STATUS_LENGTH.down);
};
