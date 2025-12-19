// file: retrive-report.queue.ts
import { PersistentQueue } from '../../dbManager/utilities';
import { ReportResponseItem } from '../../modelsManager/report-payload.modal';
import { loggerService } from '../../utilities';
import { findSourceAndDestinationsById } from '../../utilities/find-source-destination';
import { processHL7Report } from '../processors/hl7Processor/hl7Processing.service';
import { processFHIRReport } from '../processors/r4Processor/fhirProcessing.service';

export class ReportProcessingQueue extends PersistentQueue<ReportResponseItem> {
    constructor() {
        super('Report-Processing-Queue');
    }

    // This gets called automatically for each queued item
    async handle(payload: ReportResponseItem) {
        try {
            if (!payload.attachments || payload.attachments.length === 0) {
                loggerService.warn(`No attachments to download for report ${payload.id}`);
                return;
            }

            const result = findSourceAndDestinationsById(payload?.source ?? '');
            if (!result) {
                loggerService.warn(`No source found for report ${payload.id}`);
                return;
            }

            const { source, destinations } = result;

            // Delegate FHIR processing to separate service
            await processFHIRReport(payload, source, destinations);
            await processHL7Report(payload, source, destinations);

            loggerService.warn(`Processing report id: ${payload.id}, Study Number: ${payload.studyNumber}, Modality: ${payload.modality} and source deatils: ${JSON.stringify(result)}`);
        } catch (error) {
            loggerService.error(`Error processing report id: ${payload.id}. Error: ${(error as Error).message}`);
            throw error; // VERY IMPORTANT — lets parent increment retry
        }
    }
}

export const reportProcessingQueue = new ReportProcessingQueue();
