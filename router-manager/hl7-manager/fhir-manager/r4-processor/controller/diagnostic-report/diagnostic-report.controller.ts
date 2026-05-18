/**
 * @file  diagnostic-report.controller.ts
 * @description The controller file for creating a diagnostic report.
 * @author Quest-Global
 */

import { inspect } from 'util';
import { DiagnosticReportModel } from '../../../../../models-manager';
import { CONSTANT, loggerService } from '../../../../../utilities';
import { modelToFhirGetDiagnosticReport } from '../../utils/mapper/diagnostic-report/model-to-fhir.diagnostic-report.util';

const { STATUS_CODE } = CONSTANT;

/**
 * Receives patient id and returns a diagnostic report.
 *
 * @param {string} id - Patient Id.
 * @return returns a diagnostic report.
 */
export function getDiagnosticReport(id: string) {

    try {
        loggerService.info('FHIR R4: getDiagnosticReport called.');
        if (!id || id === '0') {
            loggerService.error('FHIR Patient validation failed: id should have a valid non-zero value.');
            return { statusCode: STATUS_CODE.BAD_REQUEST, data: 'Report id is invalid.' };
        }

        // TODO: Add PDF file path with dynamic S3 integration; pdfData = getPDFData();
        // Temporary data used for development/testing only.
        const pdfData: DiagnosticReportModel = {
            id,
            base64Pdf: 'dummy-base64-string'
        };
        const response = modelToFhirGetDiagnosticReport(pdfData);
        return { statusCode: STATUS_CODE.SUCCESS, data: response };
    } catch (error) {
        loggerService.error(`FHIR R4: getDiagnosticReport error: ${inspect(error)}`);
        throw error;
    }

}
