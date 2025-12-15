import { DownloadUrlResponse, ReportResponseItem } from '../../../../../modelsManager/report-payload.modal';
import { CONSTANT, loggerService } from '../../../../../utilities';
import { inspect } from 'util';
import { convertAttachmentsToBase64 } from '../../../../../utilities/base64-convert';
import { buildDiagnosticReport } from '../../utils/mapper/diagnosticreport/modelToFhir.diagnosticreport.util';
import { validateDiagnosticReportResource } from '../../utils/validator/diagnosticReport/diagnosticReport.validator';
import { ReportClient } from '../../../../../apiManager';

const { STATUS_CODE } = CONSTANT;
/**
 * Receives reports modal and send the diagnostic report.
 *
 * @param {object} modal - ReportResponseItem.
 */
export async function sendDiagnosticReport(modal: ReportResponseItem) {

    try {
        loggerService.info('FHIR R4: sendDiagnosticReport called.');
        if (!modal) {
            throw new Error('Report payload is empty');
        }

        const locations = (modal.attachments ?? [])
            .map(a => a.fileName)
            .filter(Boolean) as string[];

        const signedUrlMap: DownloadUrlResponse = await ReportClient.getDownloadUrls(locations);

        loggerService.warn(`signedUrl ${JSON.stringify(signedUrlMap)}`);

        // Convert attachments
        let presentedForm: any[] = [];
        if (modal.attachments?.length) {
            presentedForm = await Promise.all(
                modal.attachments.map(async(a) => {
                    if (!a.fileName) return null;

                    // Find presigned url for this filename
                    const match = signedUrlMap.find(
                        x => x.location === a.fileName
                    );

                    if (!match?.downloadUrl) {
                        loggerService.error(`Missing presigned URL for ${a.fileName}`);
                        return null;
                    }

                    return convertAttachmentsToBase64(a.fileName, match.downloadUrl);
                })
            ).then(results => results.filter(Boolean));
        }

        // Build the FHIR DiagnosticReport resource
        const diagnosticReport = buildDiagnosticReport(modal, presentedForm);

        const validationResult = validateDiagnosticReportResource(diagnosticReport);
        if (!validationResult.isValid) {
            loggerService.error(`FHIR DiagnosticReport validation failed: ${inspect(validationResult.message)}`);
            return { statusCode: STATUS_CODE.BAD_REQUEST, data: validationResult };
        }

        // loggerService.warn(`FHIR R4: DiagnosticReport ready to send: ${inspect(diagnosticReport)}`);

        return diagnosticReport;

    } catch (error) {
        loggerService.error(`FHIR R4: sendDiagnosticReport error: ${inspect(error)}`);
        throw error;
    }

}
