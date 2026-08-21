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
    RIS_FILE: string[];
    RIS_SFTP: string[];
};

export function getAllExpectedTargets(
    source: ConfigurationSource,
    destinations: ConfigurationDestination[],
): ExpectedTargets {
    const expected: ExpectedTargets = {
        HL7: [],
        FHIR: [],
        DICOM_NODE: [],
        RIS_FILE: [],
        RIS_SFTP: []
    };

    // Source itself can be a target
    if (source.UNIQUE_SOURCE_ID && source.TYPE) {
       expected[source.TYPE as keyof ExpectedTargets]?.push(source.UNIQUE_SOURCE_ID);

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

