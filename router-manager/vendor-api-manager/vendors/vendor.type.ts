/* eslint-disable no-unused-vars -- parameter names in these type signatures are
   documentation, not bindings; the base rule cannot tell the difference. */
/**
 * @file  vendor.type.ts
 * @description The contract a REST vendor must implement.
 *
 * ADDING A NEW VENDOR = one file implementing this, plus one line in `index.ts`.
 * Nothing else in the router changes.
 */

import { ServiceRequestModel } from '../../models-manager';
import { VendorApiRow, VendorReportUpload } from '../../models-manager/vendor-api.model';

export type VendorMapContext = {
    /** UNIQUE_SOURCE_ID — becomes worklist.source, must match the configured source. */
    source: string;
    /** The vendor modality label this row was fetched with, e.g. 'MRI'. */
    modalityName: string;
};

export type VendorDefinition = {
    /** Vendor key, matching `VendorApiSource.VENDOR`. */
    key: string;

    /**
     * The vendor's own unique STUDY id for a row. Becomes `worklist.external_id`,
     * which is how report-out later recovers the key. Return undefined to skip the row.
     */
    studyKey: (row: VendorApiRow) => string | undefined;

    /** Translate one raw row into the router's canonical order shape. */
    mapRow: (row: VendorApiRow, ctx: VendorMapContext) => ServiceRequestModel | null;

    /**
     * Build the request body for this vendor's report-upload endpoint.
     * Was `Record<string, string | undefined>` — Labmat's body nests `report: { … }`, which a
     * flat string map cannot express. ITDose's flat return still type-checks.
     */
    buildReportUpload: (input: VendorReportUpload) => Record<string, unknown>;
};
