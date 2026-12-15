import '../../api-manager'; // Load before the mapper's utilities to avoid their import cycle.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LabmatOrder } from '../../models-manager';
import { mapLabmatOrderToServiceRequests } from './labmat-to-model.util';

const order: LabmatOrder = {
    patient: { patientId: 'patient-1', patientName: 'Test Patient', patientPhoneNumber: '0000000000' },
    referral: { referringInstitutionName: 'Referring Centre' },
    visit: { visitId: 'visit-1' },
    studies: [
        { studyDescription: 'CT', procedureModality: 'CT', accessionNumber: 'a1', studyInstanceUID: '1.2.3.1', institutionName: ' Labmat Centre ' },
        { studyDescription: 'MR', procedureModality: 'MR', accessionNumber: 'a2', studyInstanceUID: '1.2.3.2', institutionName: '   ' },
        { studyDescription: 'US', procedureModality: 'US', accessionNumber: 'a3', studyInstanceUID: '1.2.3.3' },
    ],
};

test('Labmat keeps an explicit institution and uses the site only for missing values', () => {
    const requests = mapLabmatOrderToServiceRequests(order, 'LABMAT', 'Router Site');
    assert.deepEqual(requests.map(request => request.worklist?.institutionName), [
        'Labmat Centre', 'Router Site', 'Router Site',
    ]);
    assert.deepEqual(requests.map(request => request.worklist?.externalId), ['a1', 'a2', 'a3']);
});

test('Labmat does not substitute a referring institution when the site name is unavailable', () => {
    const requests = mapLabmatOrderToServiceRequests(order, 'LABMAT');
    assert.deepEqual(requests.map(request => request.worklist?.institutionName), [
        'Labmat Centre', undefined, undefined,
    ]);
});
