import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readStructuredReportArchive } from './structured-report-archive';

const base = 'http://127.0.0.1:8042';
const series = {
    event: 'OnStoredInstance',
    orthancInstanceId: 'aaaaaaaa-bbbbbbbb-cccccccc-dddddddd-eeeeeeee',
    seriesId: '1.2.3',
    studyId: '1.2',
    timestamp: '20261125_010203',
};

test('SR-only upload archives exactly one verified Orthanc instance', async(t) => {
    const archive = Buffer.from('test ZIP');
    const request = t.mock.method(globalThis, 'fetch', async(url: string, options: RequestInit) => {
        if (url.endsWith('/simplified-tags')) {
            assert.equal(url, `${base}/instances/${series.orthancInstanceId}/simplified-tags`);
            return Response.json({ Modality: 'SR', SeriesInstanceUID: series.seriesId, SOPClassUID: '1.2.840.10008.5.1.4.1.1.88.33', SOPInstanceUID: '1.2.3.4' });
        }
        assert.equal(url, `${base}/tools/create-archive`);
        assert.equal(options.method, 'POST');
        assert.deepEqual(JSON.parse(String(options.body)), { Resources: [series.orthancInstanceId], Synchronous: true });
        return new Response(archive, { headers: { 'Content-Type': 'application/zip' } });
    });
    assert.deepEqual(await readStructuredReportArchive(base, series), { bytes: archive, objectId: '1.2.3.4' });
    assert.equal(request.mock.callCount(), 2);
});

test('SR-only upload skips mixed batches, older exports, non-SR instances, and wrong series', async(t) => {
    let tags = { Modality: 'SR', SOPInstanceUID: '1.2.3.4', SOPClassUID: '1.2.840.10008.5.1.4.1.1.2', SeriesInstanceUID: series.seriesId };
    const readTags = t.mock.method(globalThis, 'fetch', async(url: string) => {
        assert.match(url, /simplified-tags$/);
        return Response.json(tags);
    });
    assert.equal(await readStructuredReportArchive(base, { ...series, event: 'OnStableSeries' }), undefined);
    assert.equal(await readStructuredReportArchive(base, { ...series, orthancInstanceId: undefined }), undefined);
    assert.equal(readTags.mock.callCount(), 0);
    assert.equal(await readStructuredReportArchive(base, series), undefined);
    tags = { ...tags, SOPClassUID: '1.2.840.10008.5.1.4.1.1.88.59' };
    assert.equal(await readStructuredReportArchive(base, series), undefined);
    tags = { ...tags, SOPClassUID: '1.2.840.10008.5.1.4.1.1.88.33', SeriesInstanceUID: '9.9' };
    assert.equal(await readStructuredReportArchive(base, series), undefined);
    assert.equal(readTags.mock.callCount(), 3);
});
