import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { checkModality, cloudStatus, editModalities, modalitySnapshot, readConfig, verifyModalities } from './local-diagnostics';
import { updateAction } from './router-update';

test('modality changes preserve other config keys and reject stale or invalid input', () => {
    const config = { SERVER_API_PASSWORD: 'fixture-only', DICOM_MODALITIES: { Scanner: ['SCANNER', '192.0.2.5', 104] } };
    const snapshot = modalitySnapshot(config);
    const payload = (entries: object, revision = snapshot.revision) => Buffer.from(JSON.stringify({ revision, DICOM_MODALITIES: entries })).toString('base64');
    assert.deepEqual(readConfig(editModalities(config, payload({ New: ['NEW', '2001:db8::1', 11112] }))), {
        SERVER_API_PASSWORD: 'fixture-only',
        DICOM_MODALITIES: { New: ['NEW', '2001:db8::1', 11112] },
    });
    assert.throws(() => editModalities(config, payload({}, 'stale')), /list changed/);
    assert.throws(() => editModalities(config, payload({ Scanner: ['SCANNER', '192.0.2.5', 65536] })), /1 to 65535/);
    assert.throws(() => editModalities(config, payload({ Scanner: ['BAD\\TITLE', '192.0.2.5', 104] })), /AE title/);
    assert.doesNotMatch(JSON.stringify(snapshot), /fixture-only/);
});

test('modality tests use the saved Orthanc entry and verify the live configuration', async(t) => {
    const config = { ORTHANC_STATUS_URL: 'http://127.0.0.1:8042', DICOM_MODALITIES: { Scanner: ['SCANNER', '192.0.2.5', 104] } };
    const mock = t.mock.method(globalThis, 'fetch', async(url: URL, options: RequestInit) => {
        assert.equal(options.redirect, 'error');
        if (url.pathname === '/modalities/Scanner/echo') {
            assert.equal(options.method, 'POST');
            return new Response(null, { status: 200 });
        }
        if (url.pathname === '/modalities') {
            assert.equal(url.search, '?expand');
            return Response.json({ Scanner: { AET: 'SCANNER', Host: '192.0.2.5', Port: 104 } });
        }
        assert.equal(url.pathname, '/system');
        return Response.json({});
    });
    await assert.rejects(checkModality(config, 'unsaved'), /not in the saved/);
    assert.equal(mock.mock.callCount(), 0);
    assert.match(await checkModality(config, 'Scanner'), /echo succeeded/);
    assert.equal(await verifyModalities(config), 'ok');
    assert.equal(await verifyModalities({ ...config, DICOM_MODALITIES: {} }), '');
});

test('cloud checks distinguish Spark authentication from S3 and omit credentials from output', async(t) => {
    const config = {
        SERVER_API_URL: 'https://spark.example/api',
        SERVER_API_USERNAME: 'operator',
        SERVER_API_PASSWORD: 'fixture-password',
        S3_CONNECTIVITY_PROBE_URL: 'https://s3.example/test?fixture-signed-url',
    };
    t.mock.method(globalThis, 'fetch', async(url: URL, options: RequestInit) => {
        assert.equal(options.redirect, 'error');
        if (url.hostname === 'spark.example') {
            assert.equal(url.pathname, '/api/auth/token');
            return Response.json({ accessToken: 'fixture-token' });
        }
        assert.equal((options.headers as Record<string, string>).Range, 'bytes=0-0');
        return new Response(null, { status: 403 });
    });
    const result = await cloudStatus(config);
    assert.match(result, /Spark API: authenticated/);
    assert.match(result, /S3 test object: read failed \(HTTP 403\)/);
    assert.doesNotMatch(result, /fixture/);
});

test('updates require a trusted release, valid rollback and verified package bytes', async(t) => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'spark-update-test-'));
    t.after(async() => fs.rm(dir, { recursive: true, force: true }));
    assert.match(await updateAction(dir, 'auto-update', async() => assert.fail('Updates are opt-in')), /disabled/);
    const { publicKey, privateKey } = generateKeyPairSync('ed25519');
    await fs.writeFile(path.join(dir, 'update-policy.json'), JSON.stringify({
        manifestUrl: 'https://updates.example/feed',
        publicKey: publicKey.export({ type: 'spki', format: 'pem' }),
        automatic: true,
    }));
    const sha256 = createHash('sha256').update('valid').digest('hex');
    const release = {
        latest: { version: '1.0.1', sha256, url: 'https://updates.example/latest' },
        rollbackSafe: true,
        rollback: { '1.0.0': { version: '1.0.0', sha256, url: 'https://updates.example/previous' } },
    };
    const manifest = { expires: '2099-01-01T00:00:00Z', platforms: { [`${process.platform}-${process.arch}`]: release } };
    let tamper = true;
    t.mock.method(globalThis, 'fetch', async(url: URL) => {
        if (url.pathname !== '/feed') return new Response('invalid installer bytes');
        const payload = Buffer.from(JSON.stringify(manifest));
        return Response.json({
            payload: payload.toString('base64'),
            signature: tamper ? Buffer.alloc(64).toString('base64') : sign(null, payload, privateKey).toString('base64'),
        });
    });
    const healthy = async() => {};
    await assert.rejects(updateAction(dir, 'check-update', healthy), /manifest signature/);
    tamper = false;
    release.rollbackSafe = false;
    await assert.rejects(updateAction(dir, 'check-update', healthy), /compatible rollback/);
    release.rollbackSafe = true;
    assert.match(await updateAction(dir, 'check-update', healthy), /1\.0\.1 is available/);
    await assert.rejects(updateAction(dir, 'install-update', healthy), /checksum verification/);
    assert.deepEqual(await fs.readdir(dir), ['update-policy.json']);
});

test('managed startup checks are advisory and throttle feed attempts for the installed version', async(t) => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'spark-startup-check-'));
    t.after(async() => fs.rm(dir, { recursive: true, force: true }));
    const { checkForStartupUpdate } = await import('./router-update');
    const { publicKey, privateKey } = generateKeyPairSync('ed25519');
    const artifact = { url: 'https://updates.example/pkg', sha256: 'f'.repeat(64) };
    const payload = Buffer.from(JSON.stringify({
        expires: '2099-01-01T00:00:00Z',
        platforms: { [`${process.platform}-${process.arch}`]: {
            latest: { ...artifact, version: '1.0.1' },
            rollbackSafe: true,
            rollback: { '1.0.0': { ...artifact, version: '1.0.0' } },
        } },
    }));
    let offline = false;
    const fetcher = t.mock.method(globalThis, 'fetch', async() => {
        if (offline) throw new Error('offline');
        return Response.json({ payload: payload.toString('base64'), signature: sign(null, payload, privateKey).toString('base64') });
    });
    await checkForStartupUpdate(dir);
    assert.equal(fetcher.mock.callCount(), 0);
    const status = path.join(dir, 'update-status');
    await fs.mkdir(status);
    await fs.writeFile(path.join(dir, 'update-policy.json'), JSON.stringify({
        manifestUrl: 'https://updates.example/feed', publicKey: publicKey.export({ type: 'spki', format: 'pem' }), automatic: false,
    }));
    await checkForStartupUpdate(dir);
    await checkForStartupUpdate(dir);
    assert.equal(fetcher.mock.callCount(), 1);
    const file = path.join(status, 'startup.json');
    const result = JSON.parse(await fs.readFile(file, 'utf8'));
    assert.equal(result.available, '1.0.1');
    await fs.writeFile(file, JSON.stringify({ ...result, checkedAt: Date.now() - 86_400_001 }));
    offline = true;
    await checkForStartupUpdate(dir);
    await checkForStartupUpdate(dir);
    assert.equal(fetcher.mock.callCount(), 2);
    assert.equal(JSON.parse(await fs.readFile(file, 'utf8')).available, undefined);
});
