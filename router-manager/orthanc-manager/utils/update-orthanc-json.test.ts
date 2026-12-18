import '../../api-manager'; // load before the utilities module: they import each other
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ENVIRONMENT } from '../../configuration-manager';
import { applyOrthancSecuritySettings } from './update-orthanc-json.util';

test('generated Orthanc config gives the Lua script the key for the stable-series webhook (R1-5812)', () => {
    const parsed: any = {};
    applyOrthancSecuritySettings(parsed);
    assert.ok(ENVIRONMENT.ORTHANC_API_PASSWORD, 'the router always has an Orthanc API password');
    assert.equal(parsed.LuaScriptsVariables?.RouterWebhookKey, ENVIRONMENT.ORTHANC_API_PASSWORD);
});
