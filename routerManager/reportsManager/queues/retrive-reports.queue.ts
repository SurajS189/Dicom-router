// file: retrive-report.queue.ts
import { PersistentQueue } from '../../dbManager/utilities';
import { sendDiagnosticReport } from '../../hl7Manager/fhirManager/r4Processor/controller/diagnosticreport/send.diagnosticreport.controller';
import { ReportResponseItem } from '../../modelsManager/report-payload.modal';
import { loggerService } from '../../utilities';
import { findSourceAndDestinationsById } from '../../utilities/find-source-destination';

export class ReportProcessingQueue extends PersistentQueue<ReportResponseItem> {

    constructor() {
        super('Report-Processing-Queue');
    }

    // This gets called automatically for each queued item
    async handle(payload: ReportResponseItem) {

        const result = findSourceAndDestinationsById(payload?.source ?? '');

        if (!payload.attachments || payload.attachments.length === 0) {
            loggerService.warn(`No attachments to download for report ${payload.id}`);
            return;
        }

        await sendDiagnosticReport(payload);

        loggerService.warn(`Processing report id: ${payload.id}, Study Number: ${payload.studyNumber}, Modality: ${payload.modality} and source deatils: ${JSON.stringify(result)}`);

    }
}

export const reportProcessingQueue = new ReportProcessingQueue();
