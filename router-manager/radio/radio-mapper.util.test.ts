import '../api-manager'; // load before the db module: utilities and api-manager import each other
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mapRisRow } from './radio-mapper.util';
import type { RisStudyRow } from './radio-client';

test('RIS patient address is not sent: SPARK address is jsonb and rejects a string', () => {
    const row = {
        VisitId: '20261029162253', PatientName: 'A', PatientAddress: '12 Street',
        AccNo: 0, StudyId: 1, DeptNo: 1, ProcedureName: 'CT', ViewName: null,
        StudyDate: null, DOB: null, Mobile: null, Email: null, Age: null, Sex: null,
    } as unknown as RisStudyRow;
    assert.equal('address' in (mapRisRow(row).patient ?? {}), false);
});

test('Radio uses the router site, not the referring institution, for Institution Name', () => {
    const row = {
        VisitId: '20261029162253', PatientName: 'A', ReferringInstitution: 'Referring Centre',
        AccNo: 0, StudyId: 1, DeptNo: 1, ProcedureName: 'CT', ViewName: null,
        StudyDate: null, DOB: null, Mobile: null, Email: null, Age: null, Sex: null,
    } as unknown as RisStudyRow;
    assert.equal(mapRisRow(row, ' Router Site ').worklist?.institutionName, 'Router Site');
    assert.equal(mapRisRow(row).worklist?.institutionName, undefined);
});
