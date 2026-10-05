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
    LABMAT: string[];
    RIS_SFTP: string[];
    RIS_FILE: string[];
};

/**
 * Whether an entry is one the matching processor would actually send to.
 *
 * The HL7, FHIR and DCM processors each skip entries that lack the connection
 * details they need — an inbound-only HL7 source has no IP or PORT, for
 * instance. Counting such an entry as an expected target leaves every report
 * permanently short of "fully delivered" and marks successful sends as FAILED,
 * so the same tests the processors use are applied here.
 */
function isDeliverable(entry: ConfigurationSource | ConfigurationDestination): boolean {
    switch (entry.TYPE) {
        case 'HL7':
            return Boolean(entry.IP && entry.PORT);

        case 'FHIR':
            return Boolean(entry.API_URL);

        case 'DICOM_NODE':
            return Boolean(entry.IP && entry.PORT && entry.AE_TITLE);

        case 'RIS_SFTP':
            return Boolean(entry.HOST && entry.USERNAME && entry.REMOTE_DIR && (entry.PASSWORD || entry.PRIVATE_KEY_PATH));

        // Without an explicit case this falls to `default: return false`, is never counted
        // as an expected target, and a FAILED delivery would report as fully delivered.
        case 'RIS_FILE':
            return Boolean(entry.OUTPUT_DIR);

        // VENDOR_API and LABMAT sources describe where orders are PULLED or RECEIVED
        // from and carry no UPLOAD_PATH of their own, so they can never be a report
        // destination themselves — the real target is a separate VENDOR_API
        // destination reached via FORWARD_IDS. Counting a source's own id here would
        // make delivery permanently unsatisfiable and pin transfer_status to FAILED
        // even after a successful upload.
        default:
            return false;
    }
}

export function getAllExpectedTargets(
    source: ConfigurationSource,
    destinations: ConfigurationDestination[],
): ExpectedTargets {
    const expected: ExpectedTargets = {
        HL7: [],
        FHIR: [],
        DICOM_NODE: [],
        VENDOR_API: [],
        LABMAT: [],
        RIS_SFTP: [],
        RIS_FILE: [],
    };

    // Source itself can be a target. The cast is needed because a source TYPE need not be
    // a target bucket — 'RADIO' has no entry here, and `?.` makes that a no-op, which is
    // the correct behaviour: a RADIO source is an order feed, never a report destination.
    if (source.UNIQUE_SOURCE_ID && source.TYPE && isDeliverable(source)) {
        expected[source.TYPE as keyof ExpectedTargets]?.push(source.UNIQUE_SOURCE_ID);
    }

    // Destinations
    destinations.forEach((d) => {
        if (d.TYPE && d.DEST_ID && isDeliverable(d)) {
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

