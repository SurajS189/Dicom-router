import { attachmentsAsBinary } from '../../utilities/download-report';
import { mapJsonToEncapsulatedHtmlDicom, mapJsonToEncapsulatedPdfDicom } from './utils/mapJsonToDicomJson.util';
import { generateDicomUid } from './utils/generateDicomUid.util';
import { ReportClient } from '../../apiManager';
import { loggerService } from '../../utilities';
import { serializeDicomJson } from './utils/serializeDicomJson.util';
import { sendDicomBuffer } from './sendDICOMBuffer';
import { SendDCMArgs, SendDCMResult } from '../../modelsManager/dicom-send.model';

export class DICOMSender {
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

        // One StudyInstanceUID shared by all report instances
        const studyInstanceUid = payload.studyUUID || generateDicomUid();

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
            const urls = await ReportClient.getDownloadUrlsByVersion(version.id);

            // ---------- PDF ----------
            if (urls.pdfDownloadUrl) {
                try {
                    const pdf = await attachmentsAsBinary(urls.pdfLocation, urls.pdfDownloadUrl);

                    if (pdf.binary) {
                        const pdfDicomJson = mapJsonToEncapsulatedPdfDicom(
                            payload,
                            version,
                            pdf.binary,
                            studyInstanceUid,
                            generateDicomUid(), // SOP Instance UID
                            generateDicomUid(), // Series Instance UID (PDF)
                        );

                        const pdfDcmBuffer = serializeDicomJson(pdfDicomJson);

                        loggerService.warn(`PDF bytes: ${pdf.binary.length}`);
                        loggerService.warn(`PDF DICOM buffer length: ${pdfDcmBuffer.length}`);

                        await sendDicomBuffer(pdfDcmBuffer, {
                            ip: targetIp,
                            port: targetPort,
                            aeTitle: targetAETitle,
                        });
                        result.sent.pdf = true;
                    }
                } catch (err) {
                    loggerService.error(`PDF send failed for ${targetIp}:${targetPort} – ${(err as Error).message}`);
                }
            }

            // ---------- HTML ----------
            if (urls.htmlDownloadUrl) {
                try {
                    const html = await attachmentsAsBinary(urls.htmlLocation, urls.htmlDownloadUrl);

                    if (html.text) {
                        const htmlDicomJson = mapJsonToEncapsulatedHtmlDicom(
                            payload,
                            version,
                            html.text,
                            studyInstanceUid,
                            generateDicomUid(), // SOP Instance UID
                            generateDicomUid(), // Series Instance UID (HTML)
                        );

                        const htmlDcmBuffer = serializeDicomJson(htmlDicomJson);
                        loggerService.warn(`Html Text bytes: ${html.text.length}`);
                        loggerService.warn(`HTML DICOM buffer length: ${htmlDcmBuffer.length}`);

                        await sendDicomBuffer(htmlDcmBuffer, {
                            ip: targetIp,
                            port: targetPort,
                            aeTitle: targetAETitle,
                        });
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
