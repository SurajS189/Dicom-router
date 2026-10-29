import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extReportPath } from './radio-ext-report';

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
