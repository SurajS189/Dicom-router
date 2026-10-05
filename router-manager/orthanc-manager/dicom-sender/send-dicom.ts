/**
 * @file send-dicom.ts
 * @description DICOM sender class to send DICOM files using storescu.
 * @author Quest-Global
 */

import { attachmentsAsBinary } from '../../utilities/report-util';
import { generateDicomUid } from '../utils/generate-dicom-uid.util';
import { ReportClient } from '../../api-manager';
import { loggerService } from '../../utilities';
import { SendDCMArgs, SendDCMResult } from '../../models-manager/dicom-send.model';
import { sendFileViaStorescu } from './send-file-via-storescu';
import { buildEncapsulatedDocumentKArgs } from './utils/map-to-args.util';
import { PatientRepository } from '../../db-manager/repository';
export class DICOMSender {
    /**
     * Resolves the DICOM PatientID for a report.
     *
     * Studies are stored locally with the PatientID they arrived with, kept on
     * the patient row as external_id. The reports API returns the worklist's
     * patient_id: the internal id on worklists created before the backend fix,
     * the hospital id (= external_id) on newer ones. Both are mapped here.
     */
    static async resolveDicomPatientId(reportPatientId?: string | null): Promise<string | null> {
        if (!reportPatientId) {
            return null;
        }

        const patient = (await PatientRepository.getByInnovxcareId(reportPatientId)) ?? (await PatientRepository.getByExternalId(reportPatientId));
        const dicomPatientId = patient?.external_id;

        return typeof dicomPatientId === 'string' && dicomPatientId.trim() !== '' ? dicomPatientId : null;
    }

    static async sendDCM(args: SendDCMArgs): Promise<SendDCMResult> {
        const { payload, targetIp, targetPort, targetAETitle } = args;

        const result: SendDCMResult = {
            target: {
                ip: targetIp,
                port: targetPort,
                aeTitle: targetAETitle,
            },
            sent: {
                pdf: false,
                html: false,
            },
        };

        if (!payload.reports || payload.reports.length === 0) {
            return result;
        }

        // The report payload carries the internal patient id, which is not a DICOM
        // identifier. Filing the document under it puts the report on a different
        // patient than the images it belongs to, so resolve the DICOM PatientID
        // captured when the study first arrived. Sending is skipped rather than
        // risking a report filed against the wrong patient.
        const dicomPatientId = await DICOMSender.resolveDicomPatientId(payload.patientId);

        if (!dicomPatientId) {
            loggerService.error(
                `DicomSender: No DICOM PatientID found for patient ${payload.patientId} on report ${payload.id}. Skipping send to ${targetIp}:${targetPort}.`,
            );
            return result;
        }

        // One StudyInstanceUID shared by all report instances
        if (!payload.studyUUID) {
            payload.studyUUID = generateDicomUid();
        }
        const studyInstanceUid = payload.studyUUID;

        for (const report of payload.reports) {
            if (!report.versions || report.versions.length === 0) {
                loggerService.warn(`DicomSender: Report ${report.id} has no versions.`);
                continue;
            }

            // Business rule: exactly one version
            const version = report.versions[0];

            if (!version?.id) {
                loggerService.warn(`DicomSender: Report ${report.id} has no valid version.`);
                continue;
            }

            // Fetch download URLs
            let urls;
            try {
                urls = await ReportClient.getDownloadUrlsByVersion(version.id);
            } catch (err) {
                loggerService.error(`Failed to fetch download URLs for report ${report.id}, version ${version.id} - ${(err as Error).message}`);
                continue;
            }

            // Ensure InstanceNumber uniqueness within a series
            let instanceCounter = 1;

            // 🔹 One Series per report
            const seriesInstanceUid = generateDicomUid();

            // 🔹 One SOP per representation
            const pdfSopInstanceUid = generateDicomUid();
            const htmlSopInstanceUid = generateDicomUid();

            // PDF
            if (urls.pdfDownloadUrl) {
                try {
                    const pdf = await attachmentsAsBinary(urls.pdfLocation, urls.pdfDownloadUrl);

                    if (pdf.binary) {
                        const kArgs = buildEncapsulatedDocumentKArgs({
                            payload,
                            patientId: dicomPatientId,
                            instanceNumber: instanceCounter++,
                            studyInstanceUid,
                            seriesInstanceUid,
                            sopInstanceUid: pdfSopInstanceUid,
                            documentTitle: 'Report (PDF Report)',
                            mimeType: 'application/pdf',
                        });

                        await sendFileViaStorescu(pdf.binary, 'pdf', kArgs, targetIp, targetPort, targetAETitle);
                        result.sent.pdf = true;
                    }
                } catch (err) {
                    loggerService.error(`PDF send failed for ${targetIp}:${targetPort} - ${(err as Error).message}`);
                }
            }

            // HTML
            if (urls.htmlDownloadUrl) {
                try {
                    const html = await attachmentsAsBinary(urls.htmlLocation, urls.htmlDownloadUrl);

                    if (html.text) {
                        const kArgs = buildEncapsulatedDocumentKArgs({
                            payload,
                            patientId: dicomPatientId,
                            instanceNumber: instanceCounter++,
                            studyInstanceUid,
                            seriesInstanceUid,
                            sopInstanceUid: htmlSopInstanceUid,
                            documentTitle: 'Report (HTML Report as html text)',
                            mimeType: 'text/html',
                        });

                        await sendFileViaStorescu(html.text, 'txt', kArgs, targetIp, targetPort, targetAETitle);
                        result.sent.html = true;
                    }
                } catch (err) {
                    loggerService.error(`HTML send failed for ${targetIp}:${targetPort} - ${(err as Error).message}`);
                }
            }
        }

        return result;
    }
}
