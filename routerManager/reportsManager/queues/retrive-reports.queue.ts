// file: report-processing-queue.ts
import { PersistentQueue } from '../../dbManager/utilities';
import { ReportResponseItem } from '../../modelsManager/report-payload.modal';
import { loggerService } from '../../utilities';

export class ReportProcessingQueue extends PersistentQueue<ReportResponseItem> {

    constructor() {
        super('Report-Processing-Queue');
    }

    // This gets called automatically for each queued item
    async handle(payload: ReportResponseItem) {

        loggerService.warn(`Processing report ID: ${payload.id}, Study Number: ${payload.studyNumber}, Modality: ${payload.modality}`);

    }
}

export const reportProcessingQueue = new ReportProcessingQueue();
