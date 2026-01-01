import { ReportClient } from '../../../apiManager';
import { sendDiagnosticReport } from '../../../hl7Manager/fhirManager/r4Processor/controller/diagnosticreport/send.diagnosticreport.controller';
import { ReportResponseItem } from '../../../modelsManager/report-payload.modal';
import { loggerService } from '../../../utilities';

interface FHIRProcessingResult {
    sentTo: string[];
}

export async function processFHIRReport(payload: ReportResponseItem, source: any, destinations: any[]): Promise<FHIRProcessingResult | null> {
    const fhirTargetSet = new Set<string>();

    // Check if source is FHIR
    if (source.TYPE === 'FHIR' && source.API_URL) {
        fhirTargetSet.add(source.API_URL);
    }

    // Check destinations for FHIR targets
    destinations.forEach((d) => {
        if (d.TYPE === 'FHIR' && d.API_URL) {
            fhirTargetSet.add(d.API_URL);
        }
    });

    const fhirTargets = Array.from(fhirTargetSet);

    if (fhirTargets.length === 0) {
        loggerService.info(`No FHIR processing needed for report id: ${payload.id}`);
        return null;
    }

    const diagnosticReportAsFHIR = await sendDiagnosticReport(payload);
    if (!diagnosticReportAsFHIR) {
        loggerService.error(`Failed to generate DiagnosticReport for report id: ${payload.id}. Skipping FHIR send.`);
        return null;
    }

    loggerService.info(`FHIR DiagnosticReport created for report id: ${payload.id}`);

    const sentTo: string[] = [];
    for (const url of fhirTargets) {
        try {
            const response = await ReportClient.sendReportToFHIRApi(url, diagnosticReportAsFHIR);
            if (response.status >= 200 && response.status < 300) {
                sentTo.push(url);
                loggerService.info(`Report id ${payload.id} sent to FHIR API at ${url}`);
            }
        } catch (error) {
            loggerService.error(`Failed to send report id ${payload.id} to ${url}: ${(error as Error).message}`);
        }
    }

    return { sentTo };
}
