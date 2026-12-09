const { ensureColumns } = require('../migration-helpers');

/**
 * @file  [20260113042742_create_message_queue.sql]
 * @description message queue functional tables
 * @author Quest-Global
 */

/**
 * @param {import('knex').Knex} knex
 */
exports.up = async function (knex) {
    await knex.schema.createTableIfNotExists('tb_message_queue', (table) => {
        table.text('id').notNullable().primary();
        table.text('queue_name').notNullable();
        table.text('payload').notNullable();
        table.integer('status').notNullable().defaultTo(0);
        table.integer('retry_count').defaultTo(0);
        table.text('error_message');
        table.integer('priority').defaultTo(0);
        table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
        table.timestamp('updated_at').notNullable().defaultTo(knex.fn.now());
    });

    await ensureColumns(knex, 'tb_message_queue', {
        queue_name: (table) => table.text('queue_name'),
        payload: (table) => table.text('payload'),
        status: (table) => table.integer('status'),
        retry_count: (table) => table.integer('retry_count'),
        error_message: (table) => table.text('error_message'),
        priority: (table) => table.integer('priority'),
        created_at: (table) => table.timestamp('created_at'),
        updated_at: (table) => table.timestamp('updated_at'),
    });
    await knex('tb_message_queue').whereNull('status').update({ status: 0 });
    await knex('tb_message_queue').whereNull('retry_count').update({ retry_count: 0 });
    await knex('tb_message_queue').whereNull('priority').update({ priority: 0 });

    // Indexes
    await knex.raw(`
      CREATE INDEX IF NOT EXISTS idx_tb_message_queue_name
      ON tb_message_queue(queue_name)
    `);

    await knex.raw(`
      CREATE INDEX IF NOT EXISTS idx_tb_message_queue_status
      ON tb_message_queue(status)
    `);

    await knex.raw(`
      CREATE INDEX IF NOT EXISTS idx_tb_message_queue_priority
      ON tb_message_queue(priority DESC)
    `);

    await knex.raw(`
      CREATE INDEX IF NOT EXISTS idx_tb_message_queue_created_at
      ON tb_message_queue(created_at)
    `);

    // Trigger to auto-update updated_at
    await knex.raw(`
      DROP TRIGGER IF EXISTS trg_tb_message_queue_touch_updated_at
    `);

    await knex.raw(`
      CREATE TRIGGER trg_tb_message_queue_touch_updated_at
      AFTER UPDATE ON tb_message_queue
      FOR EACH ROW
      WHEN NEW.updated_at <= OLD.updated_at OR NEW.updated_at IS NULL
      BEGIN
        UPDATE tb_message_queue
        SET updated_at = CURRENT_TIMESTAMP
        WHERE id = OLD.id;
      END
    `);
};
/**
 * @param {import('knex').Knex} knex
 */
exports.down = async function (knex) {
    await knex.raw(`DROP TRIGGER IF EXISTS trg_tb_message_queue_touch_updated_at`);
    await knex.schema.dropTableIfExists('tb_message_queue');
};
