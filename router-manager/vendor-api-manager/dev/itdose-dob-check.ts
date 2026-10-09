/**
 * @file  itdose-dob-check.ts
 * @description Self-check: ITDose's DOB field is synthesized from the age, so the
 *              mapper must not forward it (it would reach the modality worklist as
 *              PatientBirthDate). Age must still come through.
 *
 * Usage: npx tsx router-manager/vendor-api-manager/dev/itdose-dob-check.ts
 */
import assert from 'assert';
import { itdoseVendor } from '../vendors/itdose.vendor';

// Shape of a live GetModalityWorkList row (see itdose.vendor.ts header).
const row = {
    PatientName: 'RAKHI 25Y/F',
    PatientID: 'LSHHI1196278',
    datetimeplo: '2026-10-06 09:30:00',
    DOB: '10/12/2001',
    AccessionNumber: '2788900',
    Test_ID: 'LSHHI2788900',
    ModalityName: 'US',
    ReqProcedureDescription: 'USG WHOLE ABDOMEN',
};

const mapped = itdoseVendor.mapRow(row, { source: 'ITDOSE', modalityName: 'US' });
assert.ok(mapped, 'row should map');
assert.strictEqual(mapped.patient?.dob, undefined, 'DOB derived from age must not be forwarded');
assert.strictEqual(mapped.patient?.age, '25', 'age must still be taken from the name');
assert.strictEqual(mapped.worklist?.patientAge, '25');
console.log('ITDOSE_DOB_CHECK_OK');
