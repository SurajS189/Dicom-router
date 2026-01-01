// file: retrive-report.queue.ts
import { WorklistClient } from '../../apiManager';
import { PersistentQueue } from '../../dbManager/utilities';
import { WorklistModel } from '../../modelsManager';
import { ReportResponseItem } from '../../modelsManager/report-payload.modal';
import { CONSTANT, loggerService } from '../../utilities';
import { findSourceAndDestinationsById } from '../../utilities/find-source-destination';
import { processDCMReport } from '../processors/dcmProcessor/dcmProcessing.service';
import { processHL7Report } from '../processors/hl7Processor/hl7Processing.service';
import { processFHIRReport } from '../processors/r4Processor/fhirProcessing.service';

export class ReportProcessingQueue extends PersistentQueue<ReportResponseItem> {
    constructor() {
        super('Report-Processing-Queue');
    }

    // This gets called automatically for each queued item
    async handle(payload: ReportResponseItem) {
        try {
            if (!payload.reports || payload.reports.length === 0) {
                loggerService.warn(`No reports to download for ${payload.id}`);
                return;
            }

            const result = findSourceAndDestinationsById(payload?.source ?? '');
            if (!result) {
                loggerService.warn(`No source found for report ${payload.id}`);
                return;
            }

            const { source, destinations } = result;

            // Delegate FHIR,Hl7,DCM processing to separate service
            await processHL7Report(payload, source, destinations);
            const fhirResult = await processFHIRReport(payload, source, destinations);
            const dcmResult = await processDCMReport(payload, source, destinations);

            const anySent = (fhirResult?.sentTo?.length ?? 0) > 0 || (dcmResult?.sentTo?.length ?? 0) > 0;

            if (anySent) {
                const worklistUpdatePayload: WorklistModel = {
                    transferStatus: CONSTANT.REPORTS.TRANSFER_STATUS.TRANSFERED,
                };

                if (payload?.id) {
                    await WorklistClient.updateWorklistById(payload.id, worklistUpdatePayload);
                    loggerService.info(`Report ${payload.id} successfully delivered to at least one destination`);
                }
            }

            loggerService.warn(`Processed report id: ${payload.id}`);
        } catch (error) {
            loggerService.error(`Error processing report id: ${payload.id}. Error: ${(error as Error).message}`);
            throw error; // VERY IMPORTANT — lets parent increment retry
        }
    }
}

export const reportProcessingQueue = new ReportProcessingQueue();
