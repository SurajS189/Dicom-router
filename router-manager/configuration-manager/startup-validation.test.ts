import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateBackendUrl, validateStartupConfig } from './startup-validation';

const validConfig = {
    SERVER_API_URL: 'https://api.example.com/local/dicom',
    SERVER_API_USERNAME: 'router',
    SERVER_API_PASSWORD: 'secret',
    ORTHANC_STATUS_URL: 'http://127.0.0.1:8042',
    DICOM_MODALITIES: { dvtk: ['DVTK', '10.0.0.5', 104] as [string, string, number] },
};

test('accepts a complete https config', () => {
    assert.deepEqual(validateStartupConfig(validConfig), []);
});

test('refuses plain http to a remote backend', () => {
    const errors = validateStartupConfig({ ...validConfig, SERVER_API_URL: 'http://api.example.com/local/dicom' });
    assert.equal(errors.length, 1);
    assert.match(errors[0], /must use https/);
});

test('allows plain http only for loopback', () => {
    assert.equal(validateBackendUrl('http://localhost:5005/local/dicom'), null);
    assert.equal(validateBackendUrl('http://127.0.0.1:5005/local/dicom'), null);
    assert.notEqual(validateBackendUrl('http://192.168.1.10:5005/local/dicom'), null);
});

test('reports each missing required key by name', () => {
    const errors = validateStartupConfig({ ...validConfig, SERVER_API_PASSWORD: '', ORTHANC_STATUS_URL: undefined });
    assert.ok(errors.some((e) => e.startsWith('SERVER_API_PASSWORD is missing')));
    assert.ok(errors.some((e) => e.startsWith('ORTHANC_STATUS_URL is missing')));
});

test('rejects an unparseable backend URL and a non-object modality map', () => {
    assert.deepEqual(validateStartupConfig({ ...validConfig, SERVER_API_URL: 'not a url' }), ['SERVER_API_URL is not a valid URL.']);
    assert.deepEqual(validateStartupConfig({ ...validConfig, DICOM_MODALITIES: [] as any }), ['DICOM_MODALITIES must be an object.']);
});
