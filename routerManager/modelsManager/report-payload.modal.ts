/**
 * @file  [report-payload.model.ts]
 * @description The type for report-payload data that will be used in the queue.
 * @author Quest-Global
 */

export type ReportAttachment = {
  fileName?: string;
  url?: string;
  htmlLocation?: string;
  htmlUrl?: string;
};

export type ReportResponseItem = {
  id?: string;
  patientId?: string;
  studyDescription?: string;
  studyNumber?: string;
  studyUUID?: string;
  source?: string;
  modality?: string;
  transferStatus?: string;
  attachments?: ReportAttachment[];
};

export type ReportsResponsePayload = ReportResponseItem[];

export type DownloadUrlResponseItem = {
  location?: string;
  downloadUrl?: string | null;
  error?: string;
};

export type DownloadUrlResponse = DownloadUrlResponseItem[];


