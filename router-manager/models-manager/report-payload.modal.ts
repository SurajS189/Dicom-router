/**
 * @file  [report-payload.model.ts]
 * @description The type for report-payload data that will be used in the queue.
 * @author Quest-Global
 */

export type ReportAttachment = {
    id?: string;
    versions?: ReportAttachmentVersion[];
};

export type ReportAttachmentVersion = {
  id?: string;
  versionNumber?: number | null;
  updatedAt?: string  | null;
};

export type ReportResponseItem = {
    id?: string;
    patientId?: string | null;
    patientName?: string | null;
    studyDescription?: string | null;
    studyNumber?: string | null;
    studyUUID?: string | null;
    studyDate?: string | null;
    externalId?: string | null;
    source?: string | null;
    modality?: string | null;
    transferStatus?: string | null;
    /** Worklist status (notStarted | inProgress | completed). Absent from older backends. */
    status?: string | null;
    reports?: ReportAttachment[];
};

export type ReportsResponsePayload = ReportResponseItem[];

export type DownloadUrlResponse = {
    pdfLocation?: string | null;
    pdfDownloadUrl?: string | null;
    htmlLocation?: string | null;
    htmlDownloadUrl?: string | null;
    docxLocation?: string | null;       // null for old versions without a Word file
    docxDownloadUrl?: string | null;
    shortPdfUrl?: string | null;
};
