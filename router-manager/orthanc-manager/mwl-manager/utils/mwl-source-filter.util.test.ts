/**
 * @file  [mwl-source-filter.util.test.ts]
 * @description Regression check: MWL_SOURCES is exact-match only, so a '*' entry allows nothing (R1-5815, R-14).
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';

test('isSourceAllowed is exact-match only (no wildcard)', async() => {
    // ENVIRONMENT is read from ~/.spark-dicom-router/config.json when the module loads,
    // so point HOME at a temp dir holding a known MWL_SOURCES before importing the util.
    const home = await fs.mkdtemp(path.join(os.tmpdir(), 'mwl-source-filter-'));
    const originalHome = process.env.HOME;
    try {
        process.env.HOME = home;
        const configDir = path.join(home, '.spark-dicom-router');
        await fs.mkdir(configDir, { recursive: true });
        await fs.writeFile(path.join(configDir, 'config.json'), JSON.stringify({ MWL_SOURCES: ['RADIO', '*'] }));

        const { isSourceAllowed } = await import('./mwl-source-filter.util');

        assert.equal(isSourceAllowed('RADIO'), true, 'listed source must pass');
        assert.equal(isSourceAllowed('LABMAT'), false, 'unlisted source must be denied even when "*" is listed');
        assert.equal(isSourceAllowed(undefined), false, 'missing source must be denied');
    } finally {
        process.env.HOME = originalHome;
        await fs.rm(home, { recursive: true, force: true });
    }
});
