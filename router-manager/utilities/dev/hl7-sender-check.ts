/**
 * @file hl7-sender-check.ts
 * @description Self-check for the HL7 sender allow-list (R1-5813). Run: npx tsx router-manager/utilities/dev/hl7-sender-check.ts
 */
import assert from 'assert';
import { isConfiguredHl7Sender } from '../../hl7-manager/hl7-2x-manager/utils/hl7-sender.util';

const sources = [
    { UNIQUE_SOURCE_ID: 'LAB', TYPE: 'HL7', SENDING_APPLICATION: 'LABSYS', SENDING_FACILITY: 'HOSP1' },
    { UNIQUE_SOURCE_ID: 'FHIRX', TYPE: 'FHIR', SENDING_APPLICATION: 'FHIRSYS', SENDING_FACILITY: 'HOSP2' },
];

assert.strictEqual(isConfiguredHl7Sender(sources, 'LABSYS', 'HOSP1'), true, 'configured sender is allowed');
assert.strictEqual(isConfiguredHl7Sender(sources, 'LABSYS', 'HOSP9'), false, 'right app, wrong facility is refused');
assert.strictEqual(isConfiguredHl7Sender(sources, 'UNKNOWN', 'HOSP1'), false, 'unknown app is refused');
assert.strictEqual(isConfiguredHl7Sender(sources, 'FHIRSYS', 'HOSP2'), false, 'a non-HL7 source does not allow HL7 messages');
assert.strictEqual(isConfiguredHl7Sender(sources, '', ''), false, 'empty sender is refused');
assert.strictEqual(isConfiguredHl7Sender([], 'LABSYS', 'HOSP1'), false, 'no sources means every sender is refused');

console.log('hl7 sender checks passed');
