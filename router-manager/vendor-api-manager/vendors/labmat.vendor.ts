/**
 * @file  labmat.vendor.ts
 * @description Labmat report delivery (Endpoint B) — Receive Report API.
 *
 * Report-out only. Labmat PUSHES orders to labmat-manager's HTTP endpoint, so there is
 * no studyKey/mapRow here — those exist for POLLED vendors.
 *
 * Contract: PUT /ReceiveReport with the raw DOCX bytes as the body. The identifiers travel
 * as query parameters (the token is added by the client from the destination's TOKEN).
 * Labmat correlates on accessionNumber, NOT studyInstanceUID.
 */
import { VendorDefinition } from './vendor.type';
import { VendorReportUpload } from '../../models-manager/vendor-api.model';

export const labmatVendor: VendorDefinition = {
    key: 'LABMAT',

    // Order-in arrives over HTTP, not polling — these are never called.
    studyKey: () => undefined,
    mapRow: () => null,

    /** Query parameters for the binary upload. The report bytes are the request body. */
    buildReportUpload(input: VendorReportUpload): Record<string, string | undefined> {
        return {
            accessionNumber: input.externalId,
            studyDescription: input.studyDescription,
            pdfDownloadUrl: input.pdfDownloadUrl, // short-lived presigned S3 link to the PDF
        };
    },
};
