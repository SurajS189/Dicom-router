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

        if (!modal?.reports?.length) {
            loggerService.warn('FHIR R4: sendDiagnosticReport - Empty report payload received.');
            return null;
        }

        // Convert attachments
        const presentedForm: any[] = [];

        for (const report of modal.reports) {
            const version = report.versions?.[0];

            if (!version?.id) {
                loggerService.warn(`Report ${report.id} has no valid version.`);
                continue;
            }

            let downloadUrls: DownloadUrlResponse;
            try {
                downloadUrls = await ReportClient.getDownloadUrlsByVersion(version.id);
            } catch (error) {
                loggerService.error(
                    `Failed to fetch download URLs for reportVersion ${version.id}: ${inspect(error)}`
                );
                continue;
            }

            loggerService.warn(`Download URLs for reportVersion ${version.id}: ${inspect(downloadUrls)}`);

            /** PDF */
            if (downloadUrls.pdfDownloadUrl && downloadUrls.pdfLocation) {
                try {
                    presentedForm.push(
                        await convertAttachmentsToBase64(
                            downloadUrls.pdfLocation,
                            downloadUrls.pdfDownloadUrl
                        )
                    );
                } catch (error) {
                    loggerService.error(
                        `Failed to download PDF ${downloadUrls.pdfLocation}: ${inspect(error)}`
                    );
                }
            }

            /** HTML stored as TXT */
            if (downloadUrls.htmlDownloadUrl && downloadUrls.htmlLocation) {
                try {
                    presentedForm.push(
                        await convertAttachmentsToBase64(
                            downloadUrls.htmlLocation,
                            downloadUrls.htmlDownloadUrl
                        )
                    );
                } catch (error) {
                    loggerService.error(
                        `Failed to download HTML ${downloadUrls.htmlLocation}: ${inspect(error)}`
                    );
                }
            }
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
