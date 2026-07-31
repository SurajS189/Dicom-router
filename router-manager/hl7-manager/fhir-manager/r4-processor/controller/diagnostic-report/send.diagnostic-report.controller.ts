/**
 * @file  send.diagnostic-report.controller.ts
 * @description The controller file for sending a diagnostic report.
 * @author Quest-Global
 */

import { DownloadUrlResponse, ReportResponseItem } from '../../../../../models-manager/report-payload.modal';
import { CONSTANT, loggerService } from '../../../../../utilities';
import { inspect } from 'util';
import { convertAttachmentsToBase64 } from '../../../../../utilities/report-util';
import { buildDiagnosticReport } from '../../utils/mapper/diagnostic-report/model-to-fhir.diagnostic-report.util';
import { ReportClient } from '../../../../../api-manager';
import { DiagnosticReport } from 'fhir/r4';
import { createFhirResourceValidator } from '../../utils/validator/fhir-resource-validator.factory';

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
        const presentedForms = await Promise.all(
            modal.reports.map(async (report) => {
                const version = report.versions?.[0];

                if (!version?.id) {
                    loggerService.warn(`Report ${report.id} has no valid version.`);
                    return [];
                }

                let downloadUrls: DownloadUrlResponse;

                try {
                    downloadUrls = await ReportClient.getDownloadUrlsByVersion(version.id);

                    if (!downloadUrls) {
                        loggerService.warn(`FHIR R4: sendDiagnosticReport - No download URLs returned for reportVersion ${version.id}.`);
                        return [];
                    }
                } catch (error) {
                    loggerService.error(`FHIR R4: sendDiagnosticReport - Failed to fetch download URLs for reportVersion ${version.id}: ${inspect(error)}`);
                    return [];
                }

                // Download PDF and HTML concurrently
                const attachments = await Promise.all([
                    downloadUrls.pdfDownloadUrl && downloadUrls.pdfLocation
                        ? convertAttachmentsToBase64(downloadUrls.pdfLocation, downloadUrls.pdfDownloadUrl).catch((error) => {
                            loggerService.error(`FHIR R4: sendDiagnosticReport - Failed to download PDF ${downloadUrls.pdfLocation}: ${inspect(error)}`);
                            return null;
                        })
                        : Promise.resolve(null),

                    downloadUrls.htmlDownloadUrl && downloadUrls.htmlLocation
                        ? convertAttachmentsToBase64(downloadUrls.htmlLocation, downloadUrls.htmlDownloadUrl).catch((error) => {
                            loggerService.error(`FHIR R4: sendDiagnosticReport - Failed to download HTML ${downloadUrls.htmlLocation}: ${inspect(error)}`);
                            return null;
                        })
                        : Promise.resolve(null),
                ]);

                return attachments.filter((attachment) => attachment !== null);
            }),
        );

        const presentedForm = presentedForms.flat();

        // After all attachment download attempts have completed
        if (presentedForm.length === 0) {
            loggerService.error(`FHIR R4: sendDiagnosticReport - No report attachments could be retrieved for report id: ${modal.id}.`);
            return null;
        }

        // Build the FHIR DiagnosticReport resource
        const diagnosticReport: DiagnosticReport = buildDiagnosticReport(modal, presentedForm);

        const validateDiagnosticReportResource = createFhirResourceValidator({
            resourceType: CONSTANT.FHIR.RESOURCE_TYPE.DIAGNOSTIC_REPORT,
            label: CONSTANT.FHIR.RESOURCE_TYPE.DIAGNOSTIC_REPORT_LABEL,
        });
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
