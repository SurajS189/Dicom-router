const { ensureColumns } = require('../migration-helpers');

/**
 * @file  [20260113042105_create_patient.sql]
 * @description Table for patient
 * @author Quest-Global
 */

/**
 * @param {import('knex').Knex} knex
 */
exports.up = async function (knex) {
    await knex.schema.createTableIfNotExists('tb_patient', (table) => {
        table.text('id').notNullable().primary();

        table.text('name');
        table.text('email');
        table.text('address');
        table.text('phone');
        table.text('gender');
        table.text('dob');
        table.text('emergency_contact');
        table.text('uid_number');
        table.text('innovxcare_id');
        table.text('external_id');

        table.boolean('is_active').notNullable().defaultTo(true);

        table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
        table.timestamp('updated_at').notNullable().defaultTo(knex.fn.now());

        // CHECK constraints
        table.check('length(name) <= 100');
        table.check('length(email) <= 254');
        table.check('length(address) <= 200');
        table.check('length(phone) <= 15');
        table.check('length(gender) <= 5');
        table.check('length(emergency_contact) <= 15');
        table.check('uid_number IS NULL OR length(uid_number) = 12');
    });

    // Older installs created this table before Knex recorded migrations. Keep
    // those patient rows and fill in columns introduced by the current schema.
    await ensureColumns(knex, 'tb_patient', {
        name: (table) => table.text('name'),
        email: (table) => table.text('email'),
        address: (table) => table.text('address'),
        phone: (table) => table.text('phone'),
        gender: (table) => table.text('gender'),
        dob: (table) => table.text('dob'),
        emergency_contact: (table) => table.text('emergency_contact'),
        uid_number: (table) => table.text('uid_number'),
        innovxcare_id: (table) => table.text('innovxcare_id'),
        external_id: (table) => table.text('external_id'),
        is_active: (table) => table.boolean('is_active'),
        created_at: (table) => table.timestamp('created_at'),
        updated_at: (table) => table.timestamp('updated_at'),
    });
    await knex('tb_patient').whereNull('is_active').update({ is_active: true });

    // Preserve the legacy Aadhaar value when upgrading databases that used its
    // old column name. The compatibility column remains for safe rollback.
    if (await knex.schema.hasColumn('tb_patient', 'aadhaar_no')) {
        await knex('tb_patient').whereNull('uid_number').whereNotNull('aadhaar_no')
            .update({ uid_number: knex.ref('aadhaar_no') });
    }

    // Indexes
    await knex.raw(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_tb_patient_innovxcare_id
    ON tb_patient(innovxcare_id)
    WHERE innovxcare_id IS NOT NULL
  `);

    await knex.raw(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_tb_patient_unique_external_id
    ON tb_patient(external_id)
    WHERE external_id IS NOT NULL
  `);

    await knex.schema.raw(`
    CREATE INDEX IF NOT EXISTS idx_tb_patient_created_at
    ON tb_patient(created_at)
  `);

    // Trigger to auto-update updated_at
    await knex.raw(`
    DROP TRIGGER IF EXISTS trg_tb_patient_touch_updated_at
  `);

    await knex.raw(`
    CREATE TRIGGER trg_tb_patient_touch_updated_at
    AFTER UPDATE ON tb_patient
    FOR EACH ROW
    WHEN NEW.updated_at = OLD.updated_at
    BEGIN
      UPDATE tb_patient
      SET updated_at = CURRENT_TIMESTAMP
      WHERE id = OLD.id;
    END
  `);
};
/**
 * @param {import('knex').Knex} knex
 */
exports.down = async function (knex) {
    await knex.raw(`DROP TRIGGER IF EXISTS trg_tb_patient_touch_updated_at`);
    await knex.schema.dropTableIfExists('tb_patient');
};
