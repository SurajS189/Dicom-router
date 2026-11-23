import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { listSupportLogs, sendSupportLogs } from './support-logs';

test('a quick send uses the newest modified router log and selected files retain their original bytes', async(t) => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'spark-support-test-'));
    t.after(async() => fs.rm(directory, { recursive: true, force: true }));
    const logs = path.join(directory, 'logs');
    await fs.mkdir(logs);
    const newest = '2026-11-22T00-00-00-000Z.log';
    const older = '2026-11-23T00-00-00-000Z.log';
    const newestBytes = Buffer.from([0x00, 0xff, 0x0d, 0x0a]);
    const olderBytes = Buffer.from('older\r\n');
    await fs.writeFile(path.join(logs, newest), newestBytes);
    await fs.writeFile(path.join(logs, older), olderBytes);
    await fs.utimes(path.join(logs, older), new Date(0), new Date(0));
    await fs.writeFile(path.join(directory, 'config.json'), 'not a log');
    await fs.symlink(path.join(directory, 'config.json'), path.join(logs, '2026-11-24T00-00-00-000Z.log'));
    assert.deepEqual((await listSupportLogs(directory)).map(file => file.filename), [newest, older]);
    const sent: { filename: string; gzip: string }[][] = [];
    t.mock.method(globalThis, 'fetch', async(url: string, options: RequestInit) => {
        assert.equal(options.redirect, 'error');
        if (url.endsWith('/auth/token')) return Response.json({ accessToken: 'fixture-token' });
        assert(url.endsWith('/study/support-logs'));
        assert.equal((options.headers as Record<string, string>).Authorization, 'Bearer fixture-token');
        sent.push(JSON.parse(String(options.body)).logs);
        return Response.json({ status: 'accepted' }, { status: 201 });
    });
    const config = { SERVER_API_URL: 'https://spark.example', SERVER_API_USERNAME: 'router', SERVER_API_PASSWORD: 'fixture' };
    await sendSupportLogs(config, directory);
    await sendSupportLogs(config, directory, [older, newest].join(','));
    await assert.rejects(sendSupportLogs(config, directory, '../config.json'), /existing router logs/);
    assert.deepEqual(sent.map(group => group.map(file => file.filename)), [[newest], [older, newest]]);
    assert.deepEqual(sent.map(group => group.map(file => gunzipSync(Buffer.from(file.gzip, 'base64')))), [[newestBytes], [olderBytes, newestBytes]]);
});
