import '../../../api-manager'; // load before the utilities module: they import each other
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { extReportPath, monthDirFor, reportsFolderName, writeExternalPdfLocal } from './radio-ext-report';

const P = 'C:\\Shree International\\Radio';

test('October report folder and name', () => {
    assert.equal(extReportPath('20261028120654', 840, new Date(2026, 9, 28)), `${P}\\ExtReports_Oct2026\\Ext20261028120654i840.pdf`);
});

test('December report, two-digit view number kept as is', () => {
    assert.equal(extReportPath('20261231235959', 12, new Date(2026, 11, 31)), `${P}\\ExtReports_Dec2026\\Ext20261231235959i12.pdf`);
});

test('January report, single-digit view number', () => {
    assert.equal(extReportPath('20260105080000', 7, new Date(2026, 0, 5)), `${P}\\ExtReports_Jan2026\\Ext20260105080000i7.pdf`);
});

test('the report date decides the month, not the upload date (31 Oct reported, uploaded 1 Nov)', () => {
    const reportDate = new Date(2026, 9, 31);
    assert.match(extReportPath('20261031090000', 1, reportDate), /ExtReports_Oct2026\\/);
});

test('local copy creates the ExtReports folder, replaces an old copy, and leaves no .part file', async() => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'ext-'));
    const date = new Date(2026, 9, 28);
    await writeExternalPdfLocal(base, '20261028120654', 840, date, Buffer.from('old'));
    const target = await writeExternalPdfLocal(base, '20261028120654', 840, date, Buffer.from('new'));
    assert.equal(fs.readFileSync(target, 'utf8'), 'new');
    assert.deepEqual(fs.readdirSync(path.dirname(target)), ['Ext20261028120654i840.pdf']);
});

test('Word and PDF folders follow Radio naming: Reports_OCT2026 and Reports_OCT2026_PDFs', () => {
    assert.equal(reportsFolderName(new Date(2026, 9, 29), false), 'Reports_OCT2026');
    assert.equal(reportsFolderName(new Date(2026, 9, 29), true), 'Reports_OCT2026_PDFs');
});

test('a configured {MMMYYYY} folder takes the Radio report month, not today', () => {
    assert.equal(monthDirFor('C:/Shree International/Radio/Reports_{MMMYYYY}_PDFs', new Date(2026, 9, 31)), 'C:/Shree International/Radio/Reports_OCT2026_PDFs');
    assert.equal(monthDirFor('C:/Shree International/Radio/Reports_{MMMYYYY}', new Date(2026, 10, 1)), 'C:/Shree International/Radio/Reports_NOV2026');
});
