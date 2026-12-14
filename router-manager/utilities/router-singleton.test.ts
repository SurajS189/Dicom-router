import assert from 'node:assert/strict';
import test from 'node:test';
import { acquireRouterSingleton } from './router-singleton';

const testPipe = (name: string) => `\\\\.\\pipe\\ixc-router-${name}-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`;

test('claims a control pipe and identifies a verified existing router', async() => {
    const pipePath = testPipe('singleton');
    const first = await acquireRouterSingleton({ managerPort: 3500, pipePath });
    assert.ok(first?.owned);
    try {
        const second = await acquireRouterSingleton({ managerPort: 3500, pipePath });
        assert.ok(second && !second.owned);
        assert.equal(second.status.protocol, 'ixc-router-control/v1');
        assert.equal(second.status.pid, process.pid);
        assert.equal(second.status.managerPort, 3500);
    } finally {
        await new Promise<void>((resolve, reject) => first.server.close((error) => error ? reject(error) : resolve()));
    }
});
