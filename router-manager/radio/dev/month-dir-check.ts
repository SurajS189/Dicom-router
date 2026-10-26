/**
 * Self-check for the RIS month-folder token and the never-overwrite write.
 * Run: npx tsx router-manager/radio/dev/month-dir-check.ts
 */
import assert from 'assert';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { resolveMonthDir } from '../../reports-manager/processors/radio-sftp-processor/radio-sftp-processing.service';
import { atomicWriteIfAbsent } from '../../utilities/file-util';

(async() => {
    const oct = new Date(2026, 9, 15);
    assert.equal(resolveMonthDir('C:/Shree International/Radio/{MMMYYYY}', oct), 'C:/Shree International/Radio/OCT2026');
    assert.equal(resolveMonthDir('C:/Shree International/Radio/{MMMYYYY}', new Date(2026, 10, 1)), 'C:/Shree International/Radio/NOV2026');
    assert.equal(resolveMonthDir('C:/Shree International/Radio/{MMMYYYY}', new Date(2027, 0, 1)), 'C:/Shree International/Radio/JAN2027');
    assert.equal(resolveMonthDir('D:/Shree International/Radio/Reports_{MMMYYYY}_PDFs', oct), 'D:/Shree International/Radio/Reports_OCT2026_PDFs');
    assert.equal(resolveMonthDir('C:/Shree International/Radio/OCT2026', oct), 'C:/Shree International/Radio/OCT2026'); // no token: unchanged

    // An existing report (e.g. one the doctor made in Radio) is never replaced.
    const target = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ris-')), 'sub', '20261023105231i1919.pdf');
    assert.equal(await atomicWriteIfAbsent(target, Buffer.from('spark')), true);
    assert.equal(await atomicWriteIfAbsent(target, Buffer.from('second')), false);
    assert.equal(fs.readFileSync(target, 'utf8'), 'spark');

    console.log('month-dir-check OK');
    process.exit(0);
})();
