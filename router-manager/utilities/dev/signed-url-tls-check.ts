/**
 * @file signed-url-tls-check.ts
 * @description Self-check for certificate validation on signed-URL uploads (R-07, R1-5814).
 *              1. Upload to an HTTPS server with a self-signed certificate must FAIL (not trusted).
 *              2. A child process with NODE_EXTRA_CA_CERTS set to that certificate must SUCCEED,
 *                 proving the default trust store is used.
 *              Run: npx tsx router-manager/utilities/dev/signed-url-tls-check.ts
 */
import assert from 'assert';
import fs from 'fs';
import os from 'os';
import path from 'path';
import https from 'https';
import { execFileSync, spawn } from 'child_process';
import { S3Client } from '../../api-manager';

const CHILD_FLAG = 'SIGNED_URL_CHECK_CHILD_URL';

async function childTrustedUpload(url: string): Promise<void> {
    const ok = await S3Client.uploadToSignedUrl(url, Buffer.from('zip-bytes'));
    assert.strictEqual(ok, true, 'upload succeeds when the server certificate is trusted');
}

async function main(): Promise<void> {
    if (process.env[CHILD_FLAG]) {
        await childTrustedUpload(process.env[CHILD_FLAG] as string);
        console.log('signed-url TLS check (trusted) passed');
        return;
    }

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'signed-url-tls-'));
    const keyFile = path.join(dir, 'key.pem');
    const certFile = path.join(dir, 'cert.pem');
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', keyFile, '-out', certFile, '-days', '1',
        '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost,IP:127.0.0.1'], { stdio: 'ignore' });

    const server = https.createServer({ key: fs.readFileSync(keyFile), cert: fs.readFileSync(certFile) }, (req, res) => {
        req.resume();
        req.on('end', () => res.writeHead(200).end());
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const { port } = server.address() as { port: number };
    const url = `https://localhost:${port}/upload`;

    try {
        let refused = false;
        try {
            await S3Client.uploadToSignedUrl(url, Buffer.from('zip-bytes'));
        } catch {
            refused = true;
        }
        assert.strictEqual(refused, true, 'upload to a self-signed server must fail');
        console.log('signed-url TLS check (untrusted) passed: certificate refused');

        const child = spawn('npx', ['tsx', __filename], {
            env: { ...process.env, [CHILD_FLAG]: url, NODE_EXTRA_CA_CERTS: certFile },
            stdio: 'inherit',
        });
        const code: number = await new Promise((resolve) => child.on('exit', (c) => resolve(c ?? 1)));
        assert.strictEqual(code, 0, 'trusted-certificate child run must pass');
    } finally {
        server.close();
        fs.rmSync(dir, { recursive: true, force: true });
    }
}

main().then(() => console.log('signed-url TLS check passed'), (error) => {
    console.error(error);
    process.exit(1);
});
