import { test } from 'node:test';
import assert from 'node:assert/strict';
// api-manager must load before the vendors: utilities and api-manager import each other.
import '../../api-manager';
import { labmatVendor } from './labmat.vendor';

const base = { externalId: '12345_ST001_101', pdf: Buffer.alloc(0), pdfBase64: '', patientId: 'p1', visitId: 'v1' };

test('Labmat report query carries the accession number and study description', () => {
    assert.deepEqual(labmatVendor.buildReportUpload({ ...base, studyDescription: 'CT Scan', pdfDownloadUrl: 'https://s3.example/report.pdf?sig=x' }), {
        accessionNumber: '12345_ST001_101',
        studyDescription: 'CT Scan',
        pdfDownloadUrl: 'https://s3.example/report.pdf?sig=x',
    });
});

test('Labmat report query leaves studyDescription undefined when the worklist has none', () => {
    const query = labmatVendor.buildReportUpload({ ...base, studyDescription: undefined });
    assert.equal(query.accessionNumber, '12345_ST001_101');
    assert.equal(query.studyDescription, undefined);
});
