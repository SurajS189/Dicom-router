/**
 * @file  diagnosticreport.controller.ts
 * @description The controller file for creating a diagnostic report.
 * @author Quest-Global  
 */

import { CONSTANT, loggerService } from "../../../../../utilities";
import { getPDFData } from "../../utils/mapper/diagnosticreport/generatePdf.util";
import { modelToFhirGetDiagnosticReport } from "../../utils/mapper/diagnosticreport/modelToFhir.diagnosticreport.util";
import { fileURLToPath } from 'url';
const __filename = fileURLToPath(import.meta.url);
const logger = loggerService.createLogger(__filename);

const STATUS_CODE = CONSTANT.STATUS_CODE;

/**
 * Receives patient id and returns a diagnostic report.
 * 
 * @param {string} id - Patient Id.
 * @return returns a diagnostic report.
 */
export function getDiagnosticReport(id: string) {
    logger.info(`Fhir received data: id: ${id}\n`);

    if (!id || id === '0') {
        logger.error('FHIR Patient validation failed: id should have a valid non-zero value.');
        return { statusCode: STATUS_CODE.BAD_REQUEST, data: 'Report id is invalid.' };
    }

    // TODO: change to get pdf data from s3 rather than local.
    const pdfData = getPDFData(id, '../../../../../../../test/reports/sample_report.pdf');
    const response = modelToFhirGetDiagnosticReport(pdfData);
    logger.info(`\n Fhir parsed response: \n`, response);
    return { statusCode: STATUS_CODE.SUCCESS, data: response };
}