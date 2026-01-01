import { ReportClient } from '../../../apiManager';
import { sendDiagnosticReport } from '../../../hl7Manager/fhirManager/r4Processor/controller/diagnosticreport/send.diagnosticreport.controller';
import { ConfigurationDestination, ConfigurationSource } from '../../../modelsManager/configuration-service.model';
import { ReportResponseItem } from '../../../modelsManager/report-payload.modal';
import { loggerService } from '../../../utilities';

interface FHIRProcessingResult {
    sentTo: string[];
}

export async function processFHIRReport(payload: ReportResponseItem, source: ConfigurationSource, destinations: ConfigurationDestination[]): Promise<FHIRProcessingResult | null> {
    const fhirTargetMap = new Map<string, string>();

    // Check if source is FHIR
    if (source.TYPE === 'FHIR' && source.API_URL) {
        fhirTargetMap.set(source.API_URL, source.UNIQUE_SOURCE_ID || '');
    }

    // Check destinations for FHIR targets
    destinations.forEach((d) => {
        if (d.TYPE === 'FHIR' && d.API_URL) {
            fhirTargetMap.set(d.API_URL, d.DEST_ID || '');
        }
    });

    if (fhirTargetMap.size === 0) {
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
    for (const [url, id] of fhirTargetMap.entries()) {
        try {
            const response = await ReportClient.sendReportToFHIRApi(url, diagnosticReportAsFHIR);
            if (response.status >= 200 && response.status < 300) {
                sentTo.push(id);
                loggerService.info(`Report id ${payload.id} sent to FHIR API at ${url}`);
            }
        } catch (error) {
            loggerService.error(`Failed to send report id ${payload.id} to ${url}: ${(error as Error).message}`);
        }
    }

    return { sentTo };
}
