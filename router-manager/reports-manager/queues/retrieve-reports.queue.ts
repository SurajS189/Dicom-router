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
import { processRISFileReport } from '../processors/radio-file-processor/radio-file-processing.service';
import { processVendorApiReport } from '../processors/vendor-api-processor/vendor-api-processing.service';
import { getAllExpectedTargets, isFullyDelivered } from '../utils/report-send-checker.util';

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
            const hl7Result = await processHL7Report(payload, source, destinations);
            const fhirResult = await processFHIRReport(payload, source, destinations);
            const dcmResult = await processDCMReport(payload, source, destinations);
            const vendorResult = await processVendorApiReport(payload, source, destinations);
            const radioResult = await processRISFileReport(payload, source, destinations);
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
            // one processor covers both RIS transports, so check both target lists against its sentTo
            const radioDelivered = isFullyDelivered([...expectedTargets.RIS_FILE, ...expectedTargets.RIS_SFTP], radioResult?.sentTo);

            loggerService.info(
                `Report id: ${payload.id} delivery status - HL7: ${hl7Delivered}, FHIR: ${fhirDelivered}, DCM: ${dcmDelivered}, VENDOR_API: ${vendorDelivered}, RIS: ${radioDelivered}`,
            );
            const fullyDelivered = hl7Delivered && fhirDelivered && dcmDelivered && vendorDelivered && radioDelivered;

            const worklistUpdatePayload: WorklistUpdateModel = {
                transferStatus: fullyDelivered ? CONSTANT.REPORTS.TRANSFER_STATUS.TRANSFERED : CONSTANT.REPORTS.TRANSFER_STATUS.FAILED,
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
