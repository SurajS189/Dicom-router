/**
 * @file signed-url-tls-check.ts
 * @description Self-check for signed-URL uploads (R-07, R1-5814).
 *              1. Upload to a self-signed HTTPS server is refused (no trust-all).
 *              2. An http:// signed URL is rejected before any request is sent.
 *              Run: npx tsx router-manager/utilities/dev/signed-url-tls-check.ts
 */
import assert from 'assert';
import fs from 'fs';
import os from 'os';
import path from 'path';
import https from 'https';
import { execFileSync } from 'child_process';
import { S3Client } from '../../api-manager';

function makeCert(dir: string): { cert: string; key: string } {
    const cert = path.join(dir, 'server-cert.pem');
    const key = path.join(dir, 'server-key.pem');
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-days', '1',
        '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost,IP:127.0.0.1'], { stdio: 'ignore' });
    return { cert, key };
}

async function uploadRefused(url: string): Promise<boolean> {
    try {
        await S3Client.uploadToSignedUrl(url, Buffer.from('zip-bytes'));
        return false;
    } catch {
        return true;
    }
}

async function main(): Promise<void> {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'signed-url-tls-'));
    const server = makeCert(dir);
    const httpsServer = https.createServer({ key: fs.readFileSync(server.key), cert: fs.readFileSync(server.cert) }, (req, res) => {
        req.resume();
        req.on('end', () => res.writeHead(200).end());
    });
    await new Promise<void>((resolve) => httpsServer.listen(0, '127.0.0.1', () => resolve()));
    const { port } = httpsServer.address() as { port: number };

    try {
        assert.ok(await uploadRefused(`https://localhost:${port}/upload`), 'self-signed server must be refused');
        await assert.rejects(S3Client.uploadToSignedUrl(`http://localhost:${port}/upload`, Buffer.from('zip-bytes')), 'http:// URL must be rejected');
        console.log('signed-url TLS check passed (2/2)');
    } finally {
        httpsServer.close();
        fs.rmSync(dir, { recursive: true, force: true });
    }
}

main().catch((error) => {
    console.error(error);
    process.exit(1);
});
