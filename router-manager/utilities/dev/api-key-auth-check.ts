/**
 * Self-check for api-key-auth.ts (R1-5812). Run: npx tsx router-manager/utilities/dev/api-key-auth-check.ts
 */
import assert from 'assert';
import crypto from 'crypto';
import express from 'express';
import { apiKeyAuth } from '../api-key-auth';

async function main(): Promise<void> {
    const key = 'test-key-123';
    const hash = crypto.createHash('sha256').update(key).digest('hex');

    const app = express();
    app.get('/guarded', apiKeyAuth(() => [hash]), (_req, res) => {
        res.json({ ok: true });
    });
    app.get('/no-hash', apiKeyAuth(() => ['']), (_req, res) => {
        res.json({ ok: true });
    });

    const server = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => server.once('listening', () => resolve()));
    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    const status = async(path: string, headers: Record<string, string> = {}): Promise<number> => (await fetch(`http://127.0.0.1:${port}${path}`, { headers })).status;

    try {
        assert.strictEqual(await status('/guarded'), 401, 'no key is refused');
        assert.strictEqual(await status('/guarded', { 'x-api-key': 'wrong' }), 401, 'wrong key is refused');
        assert.strictEqual(await status('/guarded', { 'x-api-key': key }), 200, 'right key is accepted');
        assert.strictEqual(await status('/no-hash', { 'x-api-key': key }), 401, 'no configured hash fails closed');
        console.log('api-key-auth checks passed');
    } finally {
        server.close();
    }
}

main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
