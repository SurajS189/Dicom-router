import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { processModalitySync, queueModalitySync } from './modality-sync';

test('queued modality changes retry twice at 30-minute intervals and record terminal failure', async(t) => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'spark-modality-sync-'));
    t.after(async() => fs.rm(directory, { recursive: true, force: true }));
    const config = path.join(directory, 'config.json');
    const previous = { DICOM_MODALITIES: { Removed: ['OLD', '192.0.2.1', 104], Edited: ['AE', '192.0.2.2', 104] } };
    const current = {
        SERVER_API_URL: 'https://spark.example', SERVER_API_USERNAME: 'router', SERVER_API_PASSWORD: 'fixture-only',
        DICOM_MODALITIES: { Added: ['NEW', 'scanner.example', 104], Edited: ['AE', '192.0.2.2', 105] },
    };
    await fs.writeFile(config, JSON.stringify(current));
    await queueModalitySync(config, previous, current);
    const sent: unknown[] = [];
    const fetcher = t.mock.method(globalThis, 'fetch', async(url: string, options: RequestInit) => {
        if (url.endsWith('/auth/token')) return Response.json({ accessToken: 'fixture' });
        assert(url.endsWith('/study/router-modalities/sync'));
        sent.push(JSON.parse(String(options.body)));
        return new Response(null, { status: 503 });
    });
    const interval = 30 * 60 * 1000;
    await processModalitySync(config, directory, 0);
    await processModalitySync(config, directory, interval - 1);
    assert.equal(sent.length, 1);
    await processModalitySync(config, directory, interval);
    await processModalitySync(config, directory, 2 * interval);
    await processModalitySync(config, directory, 3 * interval);
    assert.equal(sent.length, 3);
    assert.equal(fetcher.mock.callCount(), 6);
    assert.deepEqual(sent[0], { changes: [
        { name: 'Removed', before: ['OLD', '192.0.2.1', 104] },
        { name: 'Edited', before: ['AE', '192.0.2.2', 104], after: ['AE', '192.0.2.2', 105] },
        { name: 'Added', after: ['NEW', 'scanner.example', 104] },
    ] });
    const failure = JSON.parse(await fs.readFile(path.join(directory, 'modality-sync-failed.json'), 'utf8'));
    assert.deepEqual(await fs.readdir(path.join(directory, 'modality-sync')), [`${failure.id}.failed`]);
    assert.equal(await fs.readFile(config, 'utf8'), JSON.stringify(current));
});
