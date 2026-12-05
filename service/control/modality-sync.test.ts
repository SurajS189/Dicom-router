import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { processModalitySync, queueModalityReconciliation, queueModalitySync } from './modality-sync';

test('modality reconciliation uses the current config, retries outages and clears its warning after success', async(t) => {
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
    let fail = true;
    const fetcher = t.mock.method(globalThis, 'fetch', async(url: string, options: RequestInit) => {
        if (url.endsWith('/auth/token')) return Response.json({ accessToken: 'fixture' });
        if (url.endsWith('/study/router-modalities') && options.method === 'GET') return Response.json({ devices: [
            { name: 'Removed', aeTitle: 'OLD', host: '192.0.2.1', port: 104 },
            { name: 'Edited', aeTitle: 'AE', host: '192.0.2.2', port: 104 },
        ] });
        assert(url.endsWith('/study/router-modalities/sync'));
        sent.push(JSON.parse(String(options.body)));
        return fail ? new Response(null, { status: 503 }) : Response.json({ status: 'synced' });
    });
    const interval = 30 * 60 * 1000;
    await processModalitySync(config, directory, 0);
    await processModalitySync(config, directory, interval - 1);
    assert.equal(sent.length, 1);
    current.DICOM_MODALITIES.Edited = ['AE', '192.0.2.2', 106];
    await fs.writeFile(config, JSON.stringify(current));
    await processModalitySync(config, directory, interval);
    await processModalitySync(config, directory, 2 * interval);
    assert.equal(sent.length, 3);
    assert.equal(fetcher.mock.callCount(), 9);
    assert.deepEqual(sent[0], { changes: [
        { name: 'Removed', before: ['OLD', '192.0.2.1', 104] },
        { name: 'Edited', before: ['AE', '192.0.2.2', 104], after: ['AE', '192.0.2.2', 105] },
        { name: 'Added', after: ['NEW', 'scanner.example', 104] },
    ] });
    assert.deepEqual((sent[1] as { changes: Array<{ after?: unknown }> }).changes[1]?.after, ['AE', '192.0.2.2', 106]);
    const failure = JSON.parse(await fs.readFile(path.join(directory, 'modality-sync-failed.json'), 'utf8'));
    assert.deepEqual(await fs.readdir(path.join(directory, 'modality-sync')), [`${failure.id}.json`]);
    fail = false;
    await processModalitySync(config, directory, 3 * interval);
    assert.deepEqual(await fs.readdir(path.join(directory, 'modality-sync')), []);
    await assert.rejects(fs.access(path.join(directory, 'modality-sync-failed.json')), { code: 'ENOENT' });
    assert.equal(await fs.readFile(config, 'utf8'), JSON.stringify(current));
});

test('managed startup reconciles backend-only modalities and does not queue duplicates', async(t) => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'spark-startup-sync-'));
    t.after(async() => fs.rm(directory, { recursive: true, force: true }));
    const config = path.join(directory, 'config.json');
    await fs.writeFile(config, JSON.stringify({
        SERVER_API_URL: 'https://spark.example', SERVER_API_USERNAME: 'router', SERVER_API_PASSWORD: 'fixture-only',
        DICOM_MODALITIES: { Scanner: ['SCAN', '192.0.2.5', 104] },
    }));
    await queueModalityReconciliation(config);
    await queueModalityReconciliation(config);
    assert.equal((await fs.readdir(path.join(directory, 'modality-sync'))).length, 1);
    const sent: unknown[] = [];
    let devices = [{ name: 'Old', aeTitle: 'OLD', host: '192.0.2.1', port: 104 }];
    t.mock.method(globalThis, 'fetch', async(url: string, options: RequestInit) => {
        if (url.endsWith('/auth/token')) return Response.json({ accessToken: 'fixture' });
        if (options.method === 'GET') return Response.json({ devices });
        sent.push(JSON.parse(String(options.body)));
        devices = [{ name: 'Scanner', aeTitle: 'SCAN', host: '192.0.2.5', port: 104 }];
        return Response.json({ status: 'synced' });
    });
    await processModalitySync(config, directory);
    assert.deepEqual(sent, [{ changes: [
        { name: 'Old', before: ['OLD', '192.0.2.1', 104] },
        { name: 'Scanner', after: ['SCAN', '192.0.2.5', 104] },
    ] }]);
    assert.deepEqual(await fs.readdir(path.join(directory, 'modality-sync')), []);
    await queueModalityReconciliation(config);
    await processModalitySync(config, directory);
    assert.equal(sent.length, 1);
});

test('missing or incompatible modality config never deletes backend devices', async(t) => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'spark-invalid-sync-'));
    t.after(async() => fs.rm(directory, { recursive: true, force: true }));
    const config = path.join(directory, 'config.json');
    const base = { SERVER_API_URL: 'https://spark.example', SERVER_API_USERNAME: 'router', SERVER_API_PASSWORD: 'fixture-only' };
    await fs.writeFile(config, JSON.stringify(base));
    await queueModalityReconciliation(config);
    let posts = 0;
    t.mock.method(globalThis, 'fetch', async(url: string, options: RequestInit) => {
        if (url.endsWith('/auth/token')) return Response.json({ accessToken: 'fixture' });
        if (options.method === 'GET') return Response.json({ devices: [{ name: 'Existing', aeTitle: 'EXIST', host: '192.0.2.1', port: 104 }] });
        posts++;
        return Response.json({ status: 'synced' });
    });
    const failures: string[] = [];
    await processModalitySync(config, directory, 0, (_attempt, _limit, reason) => failures.push(reason));
    assert.equal(posts, 0);
    assert.match(failures[0], /missing DICOM_MODALITIES/);

    await fs.writeFile(config, JSON.stringify({ ...base, DICOM_MODALITIES: { Scanner: ['SCAN', `${'a'.repeat(96)}.example`, 104] } }));
    await processModalitySync(config, directory, 30 * 60 * 1000, (_attempt, _limit, reason) => failures.push(reason));
    assert.equal(posts, 0);
    assert.match(failures[1], /100 characters/);
    assert.equal((await fs.readdir(path.join(directory, 'modality-sync'))).length, 1);
});
