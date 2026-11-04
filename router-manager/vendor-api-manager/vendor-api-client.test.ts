/* eslint-disable no-unused-vars -- callback parameter names in the test helper types are documentation, not bindings. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';
import { AddressInfo } from 'net';
// api-manager must load before the client: utilities and api-manager import each other.
import '../api-manager';
import { uploadBinaryReport } from './vendor-api-client';
import { VendorApiConnection } from '../models-manager/vendor-api.model';

type Received = { method?: string; url?: string; contentType?: string; body: Buffer };

// Local stand-in for the Receive Report API. Records what the router sent and answers
// with the status the test asks for, so the real HTTP path is exercised end to end.
async function withServer(status: number, responseBody: unknown, run: (baseUrl: string, received: Received[]) => Promise<void>) {
    const received: Received[] = [];
    const server = http.createServer((req, res) => {
        const chunks: Buffer[] = [];
        req.on('data', (chunk) => chunks.push(chunk));
        req.on('end', () => {
            received.push({ method: req.method, url: req.url, contentType: req.headers['content-type'], body: Buffer.concat(chunks) });
            res.writeHead(status, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify(responseBody));
        });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const { port } = server.address() as AddressInfo;
    try {
        await run(`http://127.0.0.1:${port}`, received);
    } finally {
        await new Promise<void>((resolve) => server.close(() => resolve()));
    }
}

// The client caches one axios instance per VENDOR key, so each test gets its own key.
let vendorSeq = 0;
function connection(baseUrl: string, token?: string): VendorApiConnection {
    return { VENDOR: `LABMAT-TEST-${++vendorSeq}`, BASE_URL: baseUrl, AUTH: 'none', BODY_FORMAT: 'binary', TOKEN: token };
}

const REPORT = Buffer.from('PK\u0003\u0004fake-docx-bytes');

test('uploadBinaryReport sends a PUT with the raw bytes and query parameters', async() => {
    await withServer(200, { status: 'Success' }, async(baseUrl, received) => {
        await uploadBinaryReport(connection(baseUrl, 'secret-token'), '/ReceiveReport', {
            accessionNumber: '12345_ST001_101',
            studyDescription: 'CT Scan & Contrast',
        }, REPORT);

        assert.equal(received.length, 1);
        const [call] = received;
        assert.equal(call.method, 'PUT');
        assert.equal(call.contentType, 'application/octet-stream');
        assert.deepEqual(call.body, REPORT);

        const query = new URL(call.url as string, 'http://x').searchParams;
        assert.equal(new URL(call.url as string, 'http://x').pathname, '/ReceiveReport');
        assert.equal(query.get('token'), 'secret-token');
        assert.equal(query.get('accessionNumber'), '12345_ST001_101');
        assert.equal(query.get('studyDescription'), 'CT Scan & Contrast');
    });
});

test('uploadBinaryReport omits the token parameter when none is configured', async() => {
    await withServer(200, {}, async(baseUrl, received) => {
        await uploadBinaryReport(connection(baseUrl), '/ReceiveReport', { accessionNumber: '1_ST_2' }, REPORT);
        assert.equal(new URL(received[0].url as string, 'http://x').searchParams.has('token'), false);
    });
});

test('uploadBinaryReport leaves out an undefined studyDescription', async() => {
    await withServer(200, {}, async(baseUrl, received) => {
        await uploadBinaryReport(connection(baseUrl, 't'), '/ReceiveReport', { accessionNumber: '1_ST_2', studyDescription: undefined }, REPORT);
        assert.equal(new URL(received[0].url as string, 'http://x').searchParams.has('studyDescription'), false);
    });
});

test('uploadBinaryReport rejects a non-2xx answer and never echoes the token', async() => {
    await withServer(401, { message: 'Invalid token for this server.' }, async(baseUrl) => {
        await assert.rejects(
            uploadBinaryReport(connection(baseUrl, 'secret-token'), '/ReceiveReport', { accessionNumber: '1_ST_2' }, REPORT),
            (error: Error) => {
                assert.match(error.message, /HTTP 401/);
                assert.doesNotMatch(error.message, /secret-token/);
                return true;
            },
        );
    });
});

test('uploadBinaryReport surfaces a 400 validation failure', async() => {
    await withServer(400, { message: 'Invalid accession number format.' }, async(baseUrl) => {
        await assert.rejects(uploadBinaryReport(connection(baseUrl, 't'), '/ReceiveReport', { accessionNumber: 'bad' }, REPORT), /HTTP 400/);
    });
});
