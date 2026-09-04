/**
 * @file  labmat.vendor.ts
 * @description Labmat report callback (Endpoint B).
 *
 * Report-out only. Labmat PUSHES orders to labmat-manager's HTTP endpoint, so there is
 * no studyKey/mapRow here — those exist for POLLED vendors.
 *
 * Body shape is fixed by the published contract in docs/labmat-integration-api.md §4.
 * Labmat correlates on accessionNumber, NOT studyInstanceUID: the Spark PACS assigns its
 * own UID to stored images, so the UID we send back is informational only (OG-5).
 */
import { VendorDefinition } from './vendor.type';
import { VendorReportUpload } from '../../models-manager/vendor-api.model';

export const labmatVendor: VendorDefinition = {
    key: 'LABMAT',

    // Order-in arrives over HTTP, not polling — these are never called.
    studyKey: () => undefined,
    mapRow: () => null,

    buildReportUpload(input: VendorReportUpload): Record<string, unknown> {
        return {
            patientId: input.patientId,
            visitId: input.visitId,
            accessionNumber: input.externalId, // matches the original study
            studyInstanceUID: input.studyUUID,
            status: 'completed',
            report: {
                format: 'pdf',
                downloadUrl: input.pdfDownloadUrl, // short-lived presigned S3 link
                generatedAt: input.generatedAt,
            },
        };
    },
};
