/**
 * @file  [retrieve-reports.queue.ts]
 * @description To retrieve data from db queue and process reports.
 * @author Quest-Global
 */
import { WorklistClient } from '../../api-manager';
import { PersistentQueue } from '../../db-manager/utilities';
import { ReportResponseItem } from '../../models-manager/report-payload.modal';
import { WorklistUpdateModel } from '../../models-manager/worklist.model';
import { CONSTANT, loggerService } from '../../utilities';
import { findSourceAndDestinationsById } from '../../utilities/find-source-destination';
import { processDCMReport } from '../processors/dcm-processor/dcm-processing.service';
import { processHL7Report } from '../processors/hl7-processor/hl7-processing.service';
import { processFHIRReport } from '../processors/r4-processor/fhir-processing.service';
import { processRISSftpReport } from '../processors/radio-sftp-processor/radio-sftp-processing.service';
import { processVendorApiReport } from '../processors/vendor-api-processor/vendor-api-processing.service';
import { getAllExpectedTargets, isFullyDelivered } from '../utils/report-send-checker.util';
import { vendorReportRetryQueue } from './vendor-report-retry.queue';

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

            const { source } = result;
            let { destinations } = result;

            // A version is also created when a report is ASSIGNED (e.g. resident → consultant),
            // so only a finalized report goes to vendors such as ITDose; the finalized
            // version arrives in a later fetch. Older backends send no status: unfiltered.
            const notFinal = Boolean(payload.status) && payload.status !== CONSTANT.REPORTS.WORKLIST_STATUS_COMPLETED;
            const vendorDeferred = notFinal && destinations.some((d) => d.TYPE === 'VENDOR_API');
            if (vendorDeferred) {
                loggerService.info(`VENDOR-API: report ${payload.id} is not finalized (status=${payload.status}) — not sending to vendors yet`);
                destinations = destinations.filter((d) => d.TYPE !== 'VENDOR_API');
            }

            // Delegate FHIR,Hl7,DCM processing to separate service
            const hl7Result = await processHL7Report(payload, source, destinations);
            const fhirResult = await processFHIRReport(payload, source, destinations);
            const dcmResult = await processDCMReport(payload, source, destinations);
            const vendorResult = await processVendorApiReport(payload, source, destinations);
            const radioResult = await processRISSftpReport(payload, source, destinations);
            loggerService.info(
                `SendTo results for report id: ${payload.id} - HL7: ${JSON.stringify(hl7Result)}, FHIR: ${JSON.stringify(fhirResult)}, DCM: ${JSON.stringify(dcmResult)}, VENDOR_API: ${JSON.stringify(vendorResult)}, RIS: ${JSON.stringify(radioResult)}`,
            );

            const expectedTargets = getAllExpectedTargets(source, destinations);
            loggerService.info(`Expected targets for report id: ${payload.id} - ${JSON.stringify(expectedTargets)}`);

            const hl7Delivered = isFullyDelivered(expectedTargets.HL7, hl7Result?.sentTo);
            const fhirDelivered = isFullyDelivered(expectedTargets.FHIR, fhirResult?.sentTo);
            const dcmDelivered = isFullyDelivered(
                expectedTargets.DICOM_NODE,
                dcmResult?.sentTo?.map((t) => t.ID),
            );
            const vendorDelivered = isFullyDelivered(expectedTargets.VENDOR_API, vendorResult?.sentTo);
            const radioDelivered = isFullyDelivered([...expectedTargets.RIS_SFTP, ...expectedTargets.RIS_FILE], radioResult?.sentTo);

            loggerService.info(
                `Report id: ${payload.id} delivery status - HL7: ${hl7Delivered}, FHIR: ${fhirDelivered}, DCM: ${dcmDelivered}, VENDOR_API: ${vendorDelivered}, RIS: ${radioDelivered}`,
            );
            const fullyDelivered = hl7Delivered && fhirDelivered && dcmDelivered && vendorDelivered && radioDelivered;

            // Vendor uploads that failed get a long-running retry of their own, so an
            // outage at the vendor does not leave the report FAILED for good.
            const failedVendorDestinations = expectedTargets.VENDOR_API.filter((id) => !vendorResult?.sentTo?.includes(id));
            for (const destinationId of failedVendorDestinations) {
                await vendorReportRetryQueue.enqueue({ report: payload, destinationId, othersDelivered: hl7Delivered && fhirDelivered && dcmDelivered && radioDelivered, queuedAt: new Date().toISOString() });
                loggerService.warn(`VENDOR-API: report ${payload.id} queued for retry to ${destinationId}`);
            }

            // A preliminary report still owes the vendor its final version: PENDING, not TRANSFERED.
            const { TRANSFER_STATUS } = CONSTANT.REPORTS;
            const worklistUpdatePayload: WorklistUpdateModel = {
                transferStatus: !fullyDelivered ? TRANSFER_STATUS.FAILED : vendorDeferred ? TRANSFER_STATUS.PENDING : TRANSFER_STATUS.TRANSFERED,
            };

            if (payload?.id) {
                await WorklistClient.updateWorklistById(payload.id, worklistUpdatePayload);
                loggerService.info(`Updated worklist transfer status for report id: ${payload.id} to ${worklistUpdatePayload.transferStatus}`);
            }
            loggerService.warn(`Processed report id: ${payload.id}`);
        } catch (error) {
            loggerService.error(`Error processing report id: ${payload.id}. Error: ${(error as Error).message}`);
            throw error; // VERY IMPORTANT — lets parent increment retry
        }
    }
}

export const reportProcessingQueue = new ReportProcessingQueue();
