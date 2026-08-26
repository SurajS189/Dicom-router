/**
 * @file  [report-send-checker.util.ts]
 * @description To check if all expected targets are sent for a report.
 * @author Quest-Global
 */

import { ConfigurationDestination, ConfigurationSource } from '../../models-manager/configuration-service.model';

type ExpectedTargets = {
    HL7: string[];
    FHIR: string[];
    DICOM_NODE: string[];
    VENDOR_API: string[];
};

export function getAllExpectedTargets(
    source: ConfigurationSource,
    destinations: ConfigurationDestination[],
): ExpectedTargets {
    const expected: ExpectedTargets = {
        HL7: [],
        FHIR: [],
        DICOM_NODE: [],
        VENDOR_API: [],
    };

    // Source itself can be a target (e.g. an HL7 source that also receives reports back).
    // EXCEPT VENDOR_API: that source describes where we PULL orders from and carries no
    // UPLOAD_PATH, so it can never be a report destination. Counting it would make
    // delivery permanently unsatisfiable and pin transfer_status to FAILED even after a
    // successful upload to the real destination.
    if (source.UNIQUE_SOURCE_ID && source.TYPE && source.TYPE !== 'VENDOR_API') {
        expected[source.TYPE]?.push(source.UNIQUE_SOURCE_ID);
    }

    // Destinations
    destinations.forEach((d) => {
        if (d.TYPE && d.DEST_ID) {
            expected[d.TYPE]?.push(d.DEST_ID);
        }
    });

    return expected;
}


export function isFullyDelivered(expected: string[], sent: string[] = []): boolean {
    if (expected.length === 0) {
        return true; // nothing required → success
    }

    return expected.every((id) => sent.includes(id));
}

