import { attachmentsAsBinary } from '../../utilities/report-util';
import { mapJsonToEncapsulatedDicom } from './utils/mapJsonToDicomJson.util';
import { generateDicomUid } from './utils/generateDicomUid.util';
import { ReportClient } from '../../apiManager';
import { loggerService } from '../../utilities';
import { SendDCMArgs, SendDCMResult } from '../../modelsManager/dicom-send.model';
import { sendDicomJsonViaDump2dcm } from './utils/sendDicomJsonViaDump2dcm';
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

            // PDF
            if (urls.pdfDownloadUrl) {
                try {
                    const pdf = await attachmentsAsBinary(urls.pdfLocation, urls.pdfDownloadUrl);

                    if (pdf.binary) {
                        const pdfDicomJson = mapJsonToEncapsulatedDicom(
                            payload,
                            version?.versionNumber ?? 1,
                            pdf.binary,
                            'application/pdf',
                            studyInstanceUid,
                            generateDicomUid(), // SOP Instance UID
                            generateDicomUid(), // Series Instance UID (PDF)
                        );

                        await sendDicomJsonViaDump2dcm(pdfDicomJson, targetIp, targetPort, targetAETitle);
                        result.sent.pdf = true;
                    }
                } catch (err) {
                    loggerService.error(`PDF send failed for ${targetIp}:${targetPort} – ${(err as Error).message}`);
                }
            }

            // HTML
            if (urls.htmlDownloadUrl) {
                try {
                    const html = await attachmentsAsBinary(urls.htmlLocation, urls.htmlDownloadUrl);

                    if (html.text) {
                        const htmlDicomJson = mapJsonToEncapsulatedDicom(
                            payload,
                            version?.versionNumber ?? 1,
                            html.text,
                            'text/html',
                            studyInstanceUid,
                            generateDicomUid(), // SOP Instance UID
                            generateDicomUid(), // Series Instance UID (HTML)
                        );

                        await sendDicomJsonViaDump2dcm(htmlDicomJson, targetIp, targetPort, targetAETitle);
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
