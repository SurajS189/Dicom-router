import '../../api-manager'; // Load before the vendor's utilities to avoid their import cycle.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { itdoseVendor } from './itdose.vendor';

const row = { Test_ID: 'study-1', PatientID: 'patient-1', PatientName: 'Test Patient', ModalityName: 'CT' };
const context = { source: 'ITDOSE', modalityName: 'CT' };

test('IT Dose keeps an explicit Institution Name and falls back to router site when blank', () => {
    assert.equal(itdoseVendor.mapRow({ ...row, InstitutionName: ' IT Dose Centre ' }, { ...context, siteName: 'Router Site' })?.worklist?.institutionName, 'IT Dose Centre');
    assert.equal(itdoseVendor.mapRow({ ...row, InstitutionName: '  ' }, { ...context, siteName: ' Router Site ' })?.worklist?.institutionName, 'Router Site');
    assert.equal(itdoseVendor.mapRow(row, context)?.worklist?.institutionName, undefined);
});
