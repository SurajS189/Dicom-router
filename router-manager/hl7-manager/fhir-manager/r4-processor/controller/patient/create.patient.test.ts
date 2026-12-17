import '../../../../../api-manager'; // load before the utilities module: they import each other
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPatient } from './create.patient.controller';

test('an invalid FHIR Patient body is refused with 400 before it is queued (R1-5812)', async() => {
    const wrongType = await createPatient({ resourceType: 'Observation' } as any);
    assert.equal(wrongType.statusCode, 400);
    const notAnObject = await createPatient('not json' as any);
    assert.equal(notAnObject.statusCode, 400);
});
