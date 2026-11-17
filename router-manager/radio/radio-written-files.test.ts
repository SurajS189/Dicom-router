import '../api-manager'; // load before the db module: utilities and api-manager import each other
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'path';
import Knex from 'knex';
import { createWrittenFiles } from './radio-written-files';

async function memoryDb() {
    const db = Knex({ client: 'sqlite3', connection: { filename: ':memory:' }, useNullAsDefault: true });
    await db.migrate.latest({ directory: path.join(__dirname, '../../assets/migrations') });
    return db;
}

test('a file the router wrote is known; a file it did not write is not', async() => {
    const db = await memoryDb();
    try {
        const store = createWrittenFiles(db);
        assert.equal(await store.wasWrittenByRouter('D:/Radio/20261029162253i1779.pdf'), false);
        await store.recordWrittenFile('D:/Radio/20261029162253i1779.pdf');
        await store.recordWrittenFile('D:/Radio/20261029162253i1779.pdf'); // second write is fine
        assert.equal(await store.wasWrittenByRouter('D:/Radio/20261029162253i1779.pdf'), true);
    } finally {
        await db.destroy();
    }
});
