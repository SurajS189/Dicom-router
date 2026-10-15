/**
 * Self-check for the RIS month-folder token. Run: npx tsx router-manager/radio/dev/month-dir-check.ts
 */
import assert from 'assert';
import { resolveMonthDir } from '../../reports-manager/processors/radio-sftp-processor/radio-sftp-processing.service';

const oct = new Date(2026, 9, 15);
assert.equal(resolveMonthDir('C:/Shree International/Radio/{MMMYYYY}', oct), 'C:/Shree International/Radio/OCT2026');
assert.equal(resolveMonthDir('C:/Shree International/Radio/{MMMYYYY}', new Date(2026, 10, 1)), 'C:/Shree International/Radio/NOV2026');
assert.equal(resolveMonthDir('C:/Shree International/Radio/{MMMYYYY}', new Date(2027, 0, 1)), 'C:/Shree International/Radio/JAN2027');
assert.equal(resolveMonthDir('C:/Shree International/Radio/OCT2026', oct), 'C:/Shree International/Radio/OCT2026'); // no token: unchanged
console.log('month-dir-check OK');
process.exit(0);
