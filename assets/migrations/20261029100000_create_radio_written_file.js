/**
 * @file  [20261029100000_create_radio_written_file.js]
 * @description Records each Word, PDF, and External Report file the router has written to a
 *              Radio folder. Only these files may be replaced by a new report version; any
 *              other file in the folder may have been made by a doctor in Radio and is kept.
 */

/**
 * @param {import('knex').Knex} knex
 */
exports.up = async function (knex) {
  await knex.schema.createTable('tb_radio_written_file', (table) => {
    table.text('path').primary();
    table.timestamp('written_at').defaultTo(knex.fn.now());
  });
};

/**
 * @param {import('knex').Knex} knex
 */
exports.down = async function (knex) {
  await knex.schema.dropTableIfExists('tb_radio_written_file');
};
