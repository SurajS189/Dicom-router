/**
 * @file  modelToFhir.diagnosticreport.util.ts
 * @description To parse the FHIR Json for report to model.
 * @author Quest-Global  
 */

import { DiagnosticReport } from "fhir/r4";
import { DiagnosticReportModel } from "../../../../../types/diagnostic-report.model";

export function modelToFhirGetDiagnosticReport(data: DiagnosticReportModel): DiagnosticReport {

    const report: DiagnosticReport = {
        resourceType: 'DiagnosticReport',
        id: data.id,
        status: 'final',
        code: {
            coding: [
                {
                    system: 'http://loinc.org',
                    code: '11502-2',
                    display: 'Laboratory report',
                },
            ],
            text: 'Lab Report',
        },
        issued: new Date().toISOString(),
        presentedForm: [
            {
                contentType: 'application/pdf',
                language: 'en',
                data: data.base64Pdf,
                title: 'Laboratory Report PDF',
            },
        ],
    };
    return report;
}
