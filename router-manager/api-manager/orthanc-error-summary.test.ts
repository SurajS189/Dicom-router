import assert from 'node:assert/strict';
import test from 'node:test';
import axios from 'axios';
import { orthancErrorSummary } from './orthanc-error-summary';

test('Orthanc HTTP errors never expose Axios credentials or request headers', () => {
    const secret = 'test-secret-should-never-appear';
    const error = new axios.AxiosError('Request failed with status code 401', 'ERR_BAD_REQUEST', {
        auth: { username: 'ixc-router', password: secret },
        headers: { Authorization: `Basic ${secret}` },
        url: `http://ixc-router:${secret}@127.0.0.1:8042/system`,
    } as any, undefined, { status: 401 } as any);
    assert.equal(orthancErrorSummary(error), 'HTTP 401');
    assert.ok(!orthancErrorSummary(error).includes(secret));
});
