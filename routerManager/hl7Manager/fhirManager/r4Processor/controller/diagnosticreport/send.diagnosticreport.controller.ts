import { DownloadUrlResponse, ReportResponseItem } from '../../../../../modelsManager/report-payload.modal';
import { loggerService } from '../../../../../utilities';
import { inspect } from 'util';
import { convertAttachmentsToBase64 } from '../../../../../utilities/base64-convert';
import { buildDiagnosticReport } from '../../utils/mapper/diagnosticreport/modelToFhir.diagnosticreport.util';
import { validateDiagnosticReportResource } from '../../utils/validator/diagnosticReport/diagnosticReport.validator';
import { ReportClient } from '../../../../../apiManager';
import { DiagnosticReport } from 'fhir/r4';

/**
 * Receives reports modal and send the diagnostic report.
 *
 * @param {object} modal - ReportResponseItem.
 */
export async function sendDiagnosticReport(modal: ReportResponseItem): Promise<DiagnosticReport | null> {
    try {
        loggerService.info('FHIR R4: sendDiagnosticReport called.');
        if (!modal) {
            loggerService.error('FHIR R4: sendDiagnosticReport - Empty report payload received.');
            return null;
        }

        /** Collect all locations (pdf + html txt) */
        const locations: string[] = [];

        modal.attachments?.forEach((a) => {
            if (a.fileName) locations.push(a.fileName);
            if (a.htmlLocation) locations.push(a.htmlLocation);
        });

        const signedUrlMap: DownloadUrlResponse = await ReportClient.getDownloadUrls(locations);

        loggerService.warn(`signedUrl ${JSON.stringify(signedUrlMap)}`);

        // Convert attachments
        let presentedForm: any[] = [];

        if (modal.attachments?.length) {
            const results = await Promise.all(
                modal.attachments.flatMap(async(a) => {
                    const forms: any[] = [];

                    /** PDF */
                    if (a.fileName) {
                        const pdfMatch = signedUrlMap.find((x) => x.location === a.fileName);

                        if (pdfMatch?.downloadUrl) {
                            try {
                                forms.push(await convertAttachmentsToBase64(a.fileName, pdfMatch.downloadUrl));
                            } catch (error) {
                                loggerService.error(`Failed to download PDF ${a.fileName}: ${inspect(error)}`);
                            }
                        }
                    }

                    /** HTML stored as TXT */
                    if (a.htmlLocation) {
                        const htmlMatch = signedUrlMap.find((x) => x.location === a.htmlLocation);

                        if (htmlMatch?.downloadUrl) {
                            try {
                                forms.push(await convertAttachmentsToBase64(a.htmlLocation, htmlMatch.downloadUrl));
                            } catch (error) {
                                loggerService.error(`Failed to download HTML ${a.htmlLocation}: ${inspect(error)}`);
                            }
                        }
                    }

                    return forms;
                }),
            );

            presentedForm = results.flat();
        }

        // Build the FHIR DiagnosticReport resource
        const diagnosticReport: DiagnosticReport = buildDiagnosticReport(modal, presentedForm);

        const validationResult = validateDiagnosticReportResource(diagnosticReport);
        if (!validationResult.isValid) {
            loggerService.error(`FHIR DiagnosticReport validation failed: ${inspect(validationResult.message)}`);
            return null;
        }

        loggerService.warn(`FHIR R4: DiagnosticReport ready to send: ${inspect(diagnosticReport)}`);

        return diagnosticReport;
    } catch (error) {
        loggerService.error(`FHIR R4: sendDiagnosticReport error: ${inspect(error)}`);
        return null;
    }
}
