/**
 * @file  [20261217100000_scrub_stored_patient_names.js]
 * @description R-10 (R1-5804): remove patient names the router stored but never reads back.
 *              - tb_patient.name and tb_worklist.patient_name are cleared (the router stops writing them).
 *              - Finished queue rows (status 1) lose their payload; they are never replayed.
 *                Unfinished rows (status 0) keep theirs so retries still work.
 *              Then VACUUM and a WAL checkpoint, so the old bytes leave the database file and the WAL.
 *
 * Runs outside Knex's migration transaction because SQLite refuses VACUUM inside a transaction.
 * The updates still run in their own transaction (all or nothing). VACUUM is best-effort: if it fails
 * (e.g. not enough disk space), the router still starts and the names are already gone from the rows.
 * secure_delete is on for every connection, so later deletes are zeroed too.
 */

exports.config = { transaction: false };

/**
 * @param {import('knex').Knex} knex
 */
exports.up = async function (knex) {
  await knex.transaction(async (trx) => {
    await trx('tb_patient').whereNotNull('name').update({ name: null });
    await trx('tb_worklist').whereNotNull('patient_name').update({ patient_name: null });
    await trx('tb_message_queue').where({ status: 1 }).update({ payload: 'null' });
  });

  try {
    await knex.raw('VACUUM');
    await knex.raw('PRAGMA wal_checkpoint(TRUNCATE)');
  } catch (error) {
    console.warn(`[R1-5804] Patient names were cleared, but VACUUM did not run (${error.message}). Old bytes stay until the next VACUUM.`);
  }
};

/**
 * Cleared names cannot be restored.
 */
exports.down = async function () {};
