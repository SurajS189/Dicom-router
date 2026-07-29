/**
 * @file  send.diagnostic-report.controller.ts
 * @description The controller file for sending a diagnostic report.
 * @author Quest-Global
 */

import { DownloadUrlResponse, ReportResponseItem } from '../../../../../models-manager/report-payload.modal';
import { loggerService } from '../../../../../utilities';
import { inspect } from 'util';
import { convertAttachmentsToBase64 } from '../../../../../utilities/report-util';
import { buildDiagnosticReport } from '../../utils/mapper/diagnostic-report/model-to-fhir.diagnostic-report.util';
import { validateDiagnosticReportResource } from '../../utils/validator/diagnostic-report/diagnostic-report.validator';
import { ReportClient } from '../../../../../api-manager';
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
                if (!downloadUrls) {
                    loggerService.warn(`FHIR R4: sendDiagnosticReport - No download URLs returned for reportVersion ${version.id}.`);
                    continue;
                }
            } catch (error) {
                loggerService.error(`Failed to fetch download URLs for reportVersion ${version.id}: ${inspect(error)}`);
                continue;
            }

            /** PDF */
            if (downloadUrls.pdfDownloadUrl && downloadUrls.pdfLocation) {
                try {
                    presentedForm.push(await convertAttachmentsToBase64(downloadUrls.pdfLocation, downloadUrls.pdfDownloadUrl));
                } catch (error) {
                    loggerService.error(`Failed to download PDF ${downloadUrls.pdfLocation}: ${inspect(error)}`);
                }
            }

            /** HTML stored as TXT */
            if (downloadUrls.htmlDownloadUrl && downloadUrls.htmlLocation) {
                try {
                    presentedForm.push(await convertAttachmentsToBase64(downloadUrls.htmlLocation, downloadUrls.htmlDownloadUrl));
                } catch (error) {
                    loggerService.error(`Failed to download HTML ${downloadUrls.htmlLocation}: ${inspect(error)}`);
                }
            }
        }

        // After all attachment download attempts have completed
        if (presentedForm.length === 0) {
            loggerService.error(`FHIR R4: sendDiagnosticReport - No report attachments could be retrieved for report id: ${modal.id}.`);
            return null;
        }

        // Build the FHIR DiagnosticReport resource
        const diagnosticReport: DiagnosticReport = buildDiagnosticReport(modal, presentedForm);

        const validationResult = validateDiagnosticReportResource(diagnosticReport);
        if (!validationResult.isValid) {
            loggerService.error(`FHIR DiagnosticReport validation failed: ${inspect(validationResult.message)}`);
            return null;
        }
        return diagnosticReport;
    } catch (error) {
        loggerService.error(`FHIR R4: sendDiagnosticReport error: ${inspect(error)}`);
        return null;
    }
}
