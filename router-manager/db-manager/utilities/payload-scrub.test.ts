import '../../api-manager'; // load before the db module: utilities and api-manager import each other
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'path';
import Knex from 'knex';
import { clearWorklistPatientName, scrubStableSeriesName, scrubWorklistItemName } from './payload-scrub';

async function memoryDb() {
    const db = Knex({ client: 'sqlite3', connection: { filename: ':memory:' }, useNullAsDefault: true });
    await db.migrate.latest({ directory: path.join(__dirname, '../../../assets/migrations') });
    return db;
}

test('scrubStableSeriesName removes the patient name and keeps the identifiers the upload needs', () => {
    const payload: any = {
        stableSeries: { seriesId: 's1', studyId: 'x' },
        worklist: { patientName: 'DOE^JANE', patientID: 'P-1', studyUUID: '1.2.3', ascensionNumber: '77' },
    };
    const out: any = scrubStableSeriesName(payload);
    assert.equal(out.worklist.patientName, undefined);
    assert.equal(out.worklist.patientID, 'P-1');
    assert.equal(out.worklist.studyUUID, '1.2.3');
    assert.equal(out.stableSeries.seriesId, 's1');
    assert.equal(payload.worklist.patientName, 'DOE^JANE', 'input object must not be mutated');
});

test('scrubWorklistItemName removes patient_name and keeps the id and source', () => {
    const item: any = { id: 'w1', patient_name: 'DOE^JANE', source: 'HL7' };
    const out: any = scrubWorklistItemName(item);
    assert.equal(out.patient_name, undefined);
    assert.equal(out.id, 'w1');
    assert.equal(out.source, 'HL7');
    assert.equal(item.patient_name, 'DOE^JANE');
});

test('clearWorklistPatientName clears only the rows for that study', async() => {
    const db = await memoryDb();
    try {
        await db('tb_worklist').insert([
            { id: 'a', study_uuid: '1.2.3', patient_name: 'DOE^JANE' },
            { id: 'b', study_uuid: '9.9.9', patient_name: 'ROE^RICK' },
        ]);
        const changed = await clearWorklistPatientName(db, '1.2.3');
        assert.equal(changed, 1);
        const rows = await db('tb_worklist').orderBy('id');
        assert.equal(rows[0].patient_name, null);
        assert.equal(rows[1].patient_name, 'ROE^RICK');
        assert.equal(await clearWorklistPatientName(db, undefined), 0, 'no study id means no update');
    } finally {
        await db.destroy();
    }
});
