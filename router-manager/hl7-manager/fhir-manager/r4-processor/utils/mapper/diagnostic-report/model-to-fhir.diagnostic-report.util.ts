/**
 * @file  model-to-fhir.diagnostic-report.util.ts
 * @description To parse the FHIR Json for report to model.
 * @author Quest-Global
 */

import { DiagnosticReport } from 'fhir/r4';
import { DiagnosticReportModel } from '../../../../../../models-manager';
import { ReportResponseItem } from '../../../../../../models-manager/report-payload.modal';
import crypto from 'crypto';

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
    // We hash the patientid inorder to avoid validation error due to slash in patientId.
    // We use Identifier value to store actual patientId.
    const patientIdSource = modal?.patientId ?? 'unknown-patient';
    const patientHash = crypto.createHash('sha256').update(patientIdSource).digest('hex').slice(0, 24);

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
                id: `patient-${patientHash}`, // using hashed patientId to avoid special character issues & using Identifier to store actual patientId
                identifier: modal?.patientId
                    ? [
                        {
                            system: 'urn:innovxcare:patientId',
                            value: modal.patientId,
                        },
                    ]
                    : undefined,
            },
        ],

        subject: {
            reference: `#${`patient-${patientHash}`}`,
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
            title: item.title,
            data: item.base64data,
        })),
    };
}
