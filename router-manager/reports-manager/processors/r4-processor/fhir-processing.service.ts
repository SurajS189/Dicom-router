import { ReportClient } from '../../../api-manager';
import { sendDiagnosticReport } from '../../../hl7-manager/fhir-manager/r4-processor/controller/diagnostic-report/send.diagnostic-report.controller';
import { ConfigurationDestination, ConfigurationSource } from '../../../models-manager/configuration-service.model';
import { ReportResponseItem } from '../../../models-manager/report-payload.modal';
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
            await ReportClient.sendReportToFHIRApi(url, diagnosticReportAsFHIR);
            sentTo.push(id);
        } catch (error) {
            loggerService.error(`Failed to send report id ${payload.id} to ${url}: ${(error as Error).message}`);
        }
    }

    return { sentTo };
}
