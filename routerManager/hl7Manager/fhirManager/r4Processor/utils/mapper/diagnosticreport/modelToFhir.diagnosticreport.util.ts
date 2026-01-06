/**
 * @file  modelToFhir.diagnosticreport.util.ts
 * @description To parse the FHIR Json for report to model.
 * @author Quest-Global
 */

import { DiagnosticReport } from 'fhir/r4';
import { DiagnosticReportModel } from '../../../../../../modelsManager';
import { ReportResponseItem } from '../../../../../../modelsManager/report-payload.modal';

/**
 * @function - Receives diagnostic report and
 *             returns the data in a response format.
 *
 * @params data - diagnostic report.
 * @return returns a diagnostic report in a response format.
 */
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

/**
 * Builds a DiagnosticReport FHIR R4 resource.
 */
export function buildDiagnosticReport(modal: ReportResponseItem, presentedForm: Array<{ contentType: string; title: string; base64data: string }>): DiagnosticReport {
    return {
        resourceType: 'DiagnosticReport',
        id: modal.id,
        status: 'final',
        category: [
            {
                coding: [
                    {
                        system: 'http://terminology.hl7.org/CodeSystem/v2-0074',
                        code: modal.modality || 'RAD',
                    },
                ],
            },
        ],
        contained: [
            {
                resourceType: 'Patient',
                id: modal?.patientId ?? 'patient-1',
            },
        ],

        subject: {
            reference: `#${modal?.patientId ?? 'patient-1'}`,
        },
        code: {
            coding: [
                {
                    system: 'http://loinc.org',
                    code: '18748-4',
                    display: 'Radiology Diagnostic study note',
                },
            ],
            text: modal.studyDescription || 'Report',
        },

        effectiveDateTime: new Date().toISOString(),
        issued: new Date().toISOString(),
        presentedForm: presentedForm.map((item) => ({
            contentType: item.contentType,
            data: item.base64data,
        })),
    };
}
