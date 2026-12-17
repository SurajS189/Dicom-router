import '../../api-manager'; // load before the db module: utilities and api-manager import each other
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import Knex from 'knex';
import { PersistentQueue } from './persistent-queue';

const MIGRATIONS = path.join(__dirname, '../../../assets/migrations');
const SCRUB = '20261217100000_scrub_stored_patient_names.js';

test('a finished queue item keeps no payload by default (R1-5804)', async() => {
    class AnyQueue extends PersistentQueue<{ patientName: string }> {
        async handle() {}
        scrub(payload: { patientName: string }) {
            return this.scrubAfterDone(payload);
        }
    }
    assert.equal(await new AnyQueue('Test-Queue').scrub({ patientName: 'DOE^JANE' }), null);
});

test('scrub migration clears stored names and finished payloads, keeps unfinished rows, leaves no name bytes', async() => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'r5804-'));
    const file = path.join(dir, 'router.sqlite');
    // Same pragmas as the app connection (db-manager/knex.ts).
    const db = Knex({
        client: 'sqlite3',
        connection: { filename: file },
        useNullAsDefault: true,
        pool: { min: 1, max: 1, afterCreate: (conn: any, done: any) => conn.run('PRAGMA secure_delete = ON', () => conn.run('PRAGMA journal_mode = WAL', done)) },
    });
    try {
        await db.migrate.latest({ directory: MIGRATIONS });
        // Re-run only the scrub migration over seeded data.
        await db('knex_migrations').where({ name: SCRUB }).del();

        await db('tb_patient').insert({ id: 'p1', name: 'ZZQNAMEONE' });
        await db('tb_worklist').insert({ id: 'w1', study_uuid: '1.2.3', patient_name: 'ZZQNAMETWO' });
        await db('tb_message_queue').insert([
            { id: 'done', queue_name: 'HL7-Message-Queue', status: 1, payload: JSON.stringify({ name: 'ZZQNAMETHREE' }) },
            { id: 'pending', queue_name: 'HL7-Message-Queue', status: 0, payload: JSON.stringify({ name: 'ZZQPENDING' }) },
        ]);

        await db.migrate.latest({ directory: MIGRATIONS });

        assert.equal((await db('tb_patient').first()).name, null);
        assert.equal((await db('tb_worklist').first()).patient_name, null);
        assert.equal((await db('tb_message_queue').where({ id: 'done' }).first()).payload, 'null');
        assert.equal((await db('tb_message_queue').where({ id: 'pending' }).first()).payload, JSON.stringify({ name: 'ZZQPENDING' }), 'unfinished items keep their payload for retries');

        await db.destroy();
        const bytes = ['', '-wal']
            .map((suffix) => file + suffix)
            .filter((f) => fs.existsSync(f))
            .map((f) => fs.readFileSync(f).toString('latin1'))
            .join('');
        for (const name of ['ZZQNAMEONE', 'ZZQNAMETWO', 'ZZQNAMETHREE']) {
            assert.ok(!bytes.includes(name), `${name} must not remain in the database file or WAL`);
        }
    } finally {
        await db.destroy().catch(() => undefined);
        fs.rmSync(dir, { recursive: true, force: true });
    }
});
