import { startConnectivityServer } from './connectivity-server';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { checkModality, cloudStatus, connectivityStatus, editModalities, modalityEchoResult, modalitySnapshot, readConfig, refreshConnectivity, verifyModalities } from './local-diagnostics';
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
    let echoStatus = 200;
    const mock = t.mock.method(globalThis, 'fetch', async(url: URL, options: RequestInit) => {
        assert.equal(options.redirect, 'error');
        if (url.pathname === '/modalities/Scanner/echo') {
            assert.equal(options.method, 'POST');
            return new Response(null, { status: echoStatus });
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
    echoStatus = 500;
    assert.deepEqual(await modalityEchoResult(config, 'Scanner'), { connected: false, detail: 'DICOM echo failed (HTTP 500)' });
    assert.equal(await verifyModalities(config), 'ok');
    assert.equal(await verifyModalities({ ...config, DICOM_MODALITIES: {} }), '');
});

test('cloud diagnostics only check SPARK API authentication and omit credentials from the result', async(t) => {
    const config = {
        SERVER_API_URL: 'https://spark.example/api',
        SERVER_API_USERNAME: 'operator',
        SERVER_API_PASSWORD: 'fixture-password',
        S3_CONNECTIVITY_PROBE_URL: 'https://s3.example/legacy-config',
    };
    const fetcher = t.mock.method(globalThis, 'fetch', async(url: URL, options: RequestInit) => {
        assert.equal(url.href, 'https://spark.example/api/auth/token');
        assert.equal(options.method, 'POST');
        assert.equal(options.redirect, 'error');
        return Response.json({ accessToken: 'fixture-token' });
    });
    const result = await cloudStatus(config);
    assert.equal(fetcher.mock.callCount(), 1);
    assert.match(result, /^SPARK API: authenticated\nChecked: /);
    assert.doesNotMatch(result, /S3|fixture/);
});

test('connectivity lists every configured modality with an independent result and a separate API light', async(t) => {
    const config = {
        SERVER_API_URL: 'https://spark.example/api',
        SERVER_API_USERNAME: 'router',
        SERVER_API_PASSWORD: 'fixture-password',
        ORTHANC_STATUS_URL: 'http://127.0.0.1:8042',
        ROUTER_NAME: 'Local router',
        CONFIGURATION_SERVICE: { SOURCES: [{ TYPE: 'RADIO' }, { TYPE: 'VENDOR_API', VENDOR: 'ITDOSE' }, { TYPE: 'LABMAT' }] },
        DICOM_MODALITIES: { Offline: ['OFFLINE', '192.0.2.6', 104], Online: ['ONLINE', '192.0.2.5', 104] },
    };
    let orthancUp = true;
    let authUp = true;
    const request = t.mock.method(globalThis, 'fetch', async(url: URL, options?: RequestInit) => {
        if (url.pathname.endsWith('/router-identity')) {
            assert.equal(new Headers(options?.headers).get('Authorization'), 'Bearer fixture');
            return Response.json({ routerName: 'Cloud router', siteName: 'Test site', orgName: 'Test org', ignored: 'private' });
        }
        if (url.hostname === 'spark.example') return authUp ? Response.json({ accessToken: 'fixture' }) : new Response(null, { status: 401 });
        if (url.pathname === '/system') return new Response(null, { status: orthancUp ? 200 : 503 });
        return new Response(null, { status: url.pathname.endsWith('/Online/echo') ? 200 : 500 });
    });
    const ping = t.mock.fn(async(host: unknown) => ({ connected: host === '192.0.2.6', detail: 'ICMP result' }));
    const first = await connectivityStatus(config, ping);
    assert.equal(first.cloud.connected, true);
    assert.deepEqual(first.modalities.map(device => device.ping.connected), [true, false]);
    assert.deepEqual(first.modalities.map(device => [device.name, device.connected]), [['Offline', false], ['Online', true]]);
    assert.deepEqual(first.identity, { routerName: 'Local router', siteName: 'Test site', orgName: 'Test org' });
    assert.deepEqual(first.configuredRIS, ['IT Dose', 'Labmate', 'Radio']);
    assert.equal(request.mock.callCount(), 5);
    const refreshed = await refreshConnectivity(config, 'Online', first, ping);
    assert.deepEqual(refreshed?.modalities, first.modalities);
    assert.deepEqual(ping.mock.calls.map(call => call.arguments[0]), ['192.0.2.6', '192.0.2.5', '192.0.2.5']);
    assert.deepEqual(request.mock.calls.slice(5).map(call => new URL(String(call.arguments[0])).pathname), ['/system', '/modalities/Online/echo']);
    assert.equal(await refreshConnectivity(config, 'unknown', first), undefined);
    orthancUp = false;
    authUp = false;
    const second = await connectivityStatus(config, ping);
    assert.equal(second.cloud.connected, false);
    assert.deepEqual(second.modalities.map(device => [device.name, device.connected]), [['Offline', null], ['Online', null]]);
    assert.deepEqual(second.modalities.map(device => device.ping.connected), [true, false]);
    assert.equal(second.identity.routerName, 'Local router');
    assert.equal(second.identity.siteName, undefined);
    assert.equal(request.mock.callCount(), 9);
});

test('the main-window listener is loopback-only and shares a diagnostic check across requests', async(t) => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'spark-connectivity-server-'));
    let checks = 0;
    const pingResult = { connected: true, detail: 'ICMP ping replied' };
    const snapshot = {
        checkedAt: '2026-11-23T11:15:00.000Z',
        cloud: { connected: true, detail: 'authenticated' },
        modalities: [{ name: 'CT Scanner', connected: false, detail: 'DICOM echo failed', ping: pingResult }],
        identity: { routerName: 'Test router' },
        configuredRIS: [],
    };
    const server = await startConnectivityServer(dir, async() => {
        checks++;
        return snapshot;
    }, async(target, previous) => target === 'CT Scanner' ? {
        ...previous,
        modalities: [{ name: target, connected: true, detail: 'DICOM echo succeeded', ping: pingResult }],
    } : undefined);
    t.after(async() => {
        server.close();
        await fs.rm(dir, { recursive: true, force: true });
    });
    assert.equal((server.address() as { address: string }).address, '127.0.0.1');
    const port = await fs.readFile(path.join(dir, 'connectivity-port.txt'), 'utf8');
    const url = `http://127.0.0.1:${port}/connectivity`;
    const options = { headers: { 'X-Spark-Router-UI': '1' } };
    assert.equal((await fetch(url)).status, 404);
    assert.equal((await fetch(url, { headers: { ...options.headers, Origin: 'https://example.org' } })).status, 404);
    assert.equal(checks, 0);
    const results = await Promise.all([fetch(url, options), fetch(url, options)]);
    assert.deepEqual(await Promise.all(results.map(response => response.json())), [snapshot, snapshot]);
    const refreshed = await fetch(`${url}?refresh=CT%20Scanner`, options);
    assert.deepEqual((await refreshed.json()).modalities, [{ name: 'CT Scanner', connected: true, detail: 'DICOM echo succeeded', ping: pingResult }]);
    assert.equal((await fetch(`${url}?refresh=unknown`, options)).status, 404);
    assert.equal(checks, 1);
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
    let installedVersionChanged = false;
    t.mock.method(globalThis, 'fetch', async(url: URL) => {
        if (url.pathname !== '/feed') return new Response('invalid installer bytes');
        if (installedVersionChanged) await fs.writeFile(path.join(dir, 'version.txt'), '1.0.2');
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
    assert.match(await updateAction(dir, 'check-update', healthy), /available, but installation requires a compatible rollback/);
    await assert.rejects(updateAction(dir, 'install-update', healthy), /compatible rollback/);
    release.rollbackSafe = true;
    assert.match(await updateAction(dir, 'check-update', healthy), /1\.0\.1 is available/);
    await assert.rejects(updateAction(dir, 'install-update', healthy), /checksum verification/);
    assert.deepEqual(await fs.readdir(dir), ['update-policy.json']);
    installedVersionChanged = true;
    await assert.rejects(updateAction(dir, 'install-update', healthy), /installed version changed/);
    assert.deepEqual((await fs.readdir(dir)).sort(), ['update-policy.json', 'version.txt']);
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
