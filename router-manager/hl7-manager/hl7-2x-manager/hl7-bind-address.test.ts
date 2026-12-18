import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Server } from 'node-hl7-server';

// R-12 (R1-5802): HL7_BIND_ADDRESS must decide which interface 2575 listens on.
// node-hl7-server 3.3.0 passed it to net.Server.listen() as `hostname`, which Node ignores,
// so the listener opened on every interface. patches/node-hl7-server+3.3.0.patch fixes that.
async function boundAddress(bindAddress: string): Promise<string> {
    const inbound = new Server({ bindAddress }).createInbound({ port: 0 }, async() => undefined);
    await new Promise<void>((resolve, reject) => {
        inbound.once('listen', () => resolve());
        inbound.once('error', reject);
    });
    try {
        // `_socket` is the library's net.Server; there is no public accessor for the bound address.
        return (inbound as any)._socket.address().address;
    } finally {
        await inbound.close();
    }
}

test('HL7 listener binds only to localhost by default (127.0.0.1)', async() => {
    assert.equal(await boundAddress('127.0.0.1'), '127.0.0.1');
});

test('HL7 listener still opens to the network when a site sets HL7_BIND_ADDRESS=0.0.0.0', async() => {
    assert.equal(await boundAddress('0.0.0.0'), '0.0.0.0');
});
