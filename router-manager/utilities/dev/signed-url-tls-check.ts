/**
 * @file signed-url-tls-check.ts
 * @description Self-check for signed-URL uploads and UPLOAD_CA_FILE (R-07, R1-5814).
 *              1. No UPLOAD_CA_FILE: upload to a self-signed HTTPS server is refused.
 *              2. UPLOAD_CA_FILE = that server's CA: upload succeeds.
 *              3. UPLOAD_CA_FILE = a missing path: upload throws (no silent fallback).
 *              4. UPLOAD_CA_FILE = an unrelated CA: upload is still refused (no trust-all).
 *              Run: npx tsx router-manager/utilities/dev/signed-url-tls-check.ts
 */
import assert from 'assert';
import fs from 'fs';
import os from 'os';
import path from 'path';
import https from 'https';
import { execFileSync } from 'child_process';
import { S3Client } from '../../api-manager';

function makeCert(dir: string, name: string): { cert: string; key: string } {
    const cert = path.join(dir, `${name}-cert.pem`);
    const key = path.join(dir, `${name}-key.pem`);
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-days', '1',
        '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost,IP:127.0.0.1'], { stdio: 'ignore' });
    return { cert, key };
}

async function uploadOutcome(url: string, caFile: string): Promise<'ok' | 'refused' | 'threw'> {
    try {
        return (await S3Client.uploadToSignedUrl(url, Buffer.from('zip-bytes'), caFile)) ? 'ok' : 'refused';
    } catch {
        return 'refused';
    }
}

async function main(): Promise<void> {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'signed-url-tls-'));
    const server = makeCert(dir, 'server');
    const other = makeCert(dir, 'other');
    const https1 = https.createServer({ key: fs.readFileSync(server.key), cert: fs.readFileSync(server.cert) }, (req, res) => {
        req.resume();
        req.on('end', () => res.writeHead(200).end());
    });
    await new Promise<void>((resolve) => https1.listen(0, '127.0.0.1', () => resolve()));
    const { port } = https1.address() as { port: number };
    const url = `https://localhost:${port}/upload`;

    try {
        assert.strictEqual(await uploadOutcome(url, ''), 'refused', 'no CA file: self-signed server is refused');

        assert.strictEqual(await uploadOutcome(url, server.cert), 'ok', 'CA file for that server: upload succeeds');

        await assert.rejects(S3Client.uploadToSignedUrl(url, Buffer.from('zip-bytes'), path.join(dir, 'missing.pem')), 'missing CA file must throw');

        assert.strictEqual(await uploadOutcome(url, other.cert), 'refused', 'unrelated CA file: server is still refused');

        await assert.rejects(S3Client.uploadToSignedUrl(url.replace('https://', 'http://'), Buffer.from('zip-bytes'), server.cert), 'http:// URL must be rejected');

        console.log('signed-url TLS check passed (5/5)');
    } finally {
        https1.close();
        fs.rmSync(dir, { recursive: true, force: true });
    }
}

main().catch((error) => {
    console.error(error);
    process.exit(1);
});
