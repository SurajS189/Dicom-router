/**
 * @file  [20261006100000_add_accession_to_worklist_map.js]
 * @description Stores the accession number and patient id of each .wl on its
 *              tb_worklist_map row, so a scan from a machine that generates its own
 *              StudyInstanceUID can still be matched to the order it was taken for.
 */

/**
 * @param {import('knex').Knex} knex
 */
exports.up = async function (knex) {
  const hasAccession = await knex.schema.hasColumn('tb_worklist_map', 'accession_number');
  const hasPatientId = await knex.schema.hasColumn('tb_worklist_map', 'patient_id');
  if (!hasAccession || !hasPatientId) {
    await knex.schema.alterTable('tb_worklist_map', (table) => {
      if (!hasAccession) table.text('accession_number').nullable();
      if (!hasPatientId) table.text('patient_id').nullable();
    });
  }

  await knex.raw(`
    CREATE INDEX IF NOT EXISTS idx_tb_worklist_map_accession_number
    ON tb_worklist_map(accession_number);
  `);
};

/**
 * @param {import('knex').Knex} knex
 */
exports.down = async function (knex) {
  await knex.raw(`DROP INDEX IF EXISTS idx_tb_worklist_map_accession_number;`);
  await knex.schema.alterTable('tb_worklist_map', (table) => {
    table.dropColumn('patient_id');
    table.dropColumn('accession_number');
  });
};
