/**
 * @file  [stable-series.queue.ts]
 * @description Orthanc message queue for queuing.
 * @author Quest-Global
 */

import { OrthancPayload, ServiceRequestModel } from '../../../models-manager';
import { PersistentQueue } from '../../../db-manager/utilities';
import { CONSTANT, loggerService, parseDate } from '../../../utilities';
import { imagePushHandler } from '../processors/image-push-handler.processor';
import { inspect } from 'util';
import { WorklistService } from '../../../db-manager/services';
import { normalizePatientAge } from '../../../utilities/normalize-age';
import { formatPatientName } from '../../../utilities/format-patient-name';
import { worklistMapRepository } from '../../../db-manager/repository';
import { ENVIRONMENT } from '../../../configuration-manager';
import { maskPhi } from '../../../utilities/phi-mask';
import knex from '../../../db-manager/knex';
import { clearWorklistPatientName, scrubStableSeriesName } from '../../../db-manager/utilities/payload-scrub';
import { unwrapResponseBody } from '../../../api-manager/unwrap-response';

/**
 * Maps incoming order/worklist data into a ServiceRequestModel
 */
export function mapToServiceRequestModel(worklist: any): ServiceRequestModel {
    // DICOM PN carries empty components as "^" (e.g. "NIMBALKAR^^^^"); send a plain name to SPARK.
    const patientName = formatPatientName(worklist?.patientName);
    const patient = {
        id: worklist?.patientID ? String(worklist?.patientID) : undefined,
        name: patientName ?? CONSTANT.DEFAULT_PATIENT_NAME,
        gender: worklist?.patientSex ? String(worklist?.patientSex) : undefined,
        age: normalizePatientAge(worklist?.patientAge),
    };
    // A queue retry reuses this object, and the first attempt has already turned studyDate into a Date.
    // studyDateVal keeps the raw YYYYMMDD string, so read it first.
    const rawStudyDate = worklist?.studyDateVal ?? worklist?.studyDate;
    const visit = {
        // One visit per patient and study date, so a returning patient's new scan gets its own visit date.
        id: worklist?.patientID && rawStudyDate ? `${String(worklist.patientID)}_${String(rawStudyDate)}` : worklist?.patientID ? String(worklist?.patientID) : undefined,
        visitStatus: CONSTANT.DEFAULT_VISIT_STATUS,
        // The modality's study date is the visit date; without it the backend stamps the upload time.
        visitDate: rawStudyDate ? parseDate(String(rawStudyDate), 'utc') ?? undefined : undefined,
    };

    worklist.patientID = worklist?.patientID ? String(worklist?.patientID) : undefined;
    worklist.patientName = patientName ?? worklist?.patientName;
    worklist.studyDateVal = rawStudyDate ? String(rawStudyDate) : null;
    // Preserve the DICOM calendar date when the worklist payload is serialized to UTC.
    worklist.studyDate = rawStudyDate ? parseDate(String(rawStudyDate), 'utc') : null;
    worklist.ascensionNumber = worklist?.ascensionNumber ? String(worklist?.ascensionNumber) : undefined;
    worklist.numberOfImages = worklist?.numberOfImages ? String(worklist?.numberOfImages) : undefined;
    worklist.numberOfSeries = worklist?.numberOfSeries ? String(worklist?.numberOfSeries) : undefined;
    worklist.studyNumber = worklist?.studyNumber ? String(worklist?.studyNumber) : undefined;
    worklist.pacsSyncStatus = CONSTANT.PACS_SYNC_STATUS.NOT_STARTED;
    worklist.externalId = worklist?.studyUUID ? String(worklist?.studyUUID) : undefined;
    // Studies that arrive as images carry no source of their own, which would leave
    // their reports unroutable: report delivery looks destinations up by source id.
    worklist.source = worklist?.source || ENVIRONMENT.REPORT_DEFAULT_SOURCE;

    const fullPayload: ServiceRequestModel = {
        patient,
        visit,
        worklist,
    };

    return fullPayload;
}

export class OrthancStableSeriesQueueClass extends PersistentQueue<OrthancPayload> {
    constructor() {
        // A scan is already on the machine's side as "sent", so giving up after three
        // quick attempts silently loses it during any internet outage. Keep retrying
        // (the zip stays on disk until it uploads; re-uploading is idempotent).
        super('Orthanc-StableSeriesQueue', { maxAttempts: CONSTANT.QUEUE.LONG_RETRY.MAX_ATTEMPTS, maxBackoffMs: CONSTANT.QUEUE.LONG_RETRY.MAX_BACKOFF_MS });
    }

    /**
     * Once the item has succeeded, clears the name from the local worklist row and from the stored payload.
     * The cloud worklist and the .wl file already hold it, and nothing else reads it back from the local DB.
     * Not run when the item runs out of attempts, so a later retry still has the name.
     */
    protected async scrubAfterDone(payload: OrthancPayload): Promise<OrthancPayload> {
        // A failed DB clear must not skip the payload scrub, or the name stays in the stored payload.
        await clearWorklistPatientName(knex, payload?.worklist?.studyUUID).catch((e) => loggerService.warn(`Could not clear worklist patient name: ${e?.message}`));
        return scrubStableSeriesName(payload);
    }

    /**
     * This method is executed automatically by the queue’s asynchronous worker system.
     *
     * @param payload - The combined payload containing: `stableSeries`,`worklist`
     *
     * @returns A promise that resolves once the stable series and worklist operations are completed.
     */
    async handle(payload: OrthancPayload) {
        const { stableSeries, worklist } = payload;

        loggerService.info(`Processing seriesId: ${stableSeries?.seriesId} for patient: ${maskPhi(worklist?.patientID)} with studyInstanceUID: ${worklist?.studyUUID} and acsensionNumber: ${worklist?.ascensionNumber}`);

        try {
            // Normalize worklist
            const worklistData = mapToServiceRequestModel(worklist);

            // Create Worklist entry if needed
            let innovxcareId = await worklistMapRepository.getByStudyInstanceId(worklist?.studyUUID as string);

            // Some machines generate their own StudyInstanceUID instead of using the one
            // from the worklist. Fall back to the accession number they copied from the
            // .wl, otherwise the scan becomes a new exam and the order is never fulfilled.
            if (!innovxcareId && worklist?.ascensionNumber) {
                innovxcareId = await worklistMapRepository.getByAccessionNumber(String(worklist.ascensionNumber), worklist?.patientID ? String(worklist.patientID) : undefined);
                if (innovxcareId && worklist?.studyUUID) {
                    await worklistMapRepository.insertOrUpdate(innovxcareId, worklist.studyUUID);
                    loggerService.info(`Matched seriesId=${stableSeries?.seriesId} to worklist ${innovxcareId} by accession number ${worklist.ascensionNumber} (machine used its own StudyInstanceUID)`);
                }
            }

            if (innovxcareId) {
                stableSeries.studyId = innovxcareId;
                loggerService.info(`Already existing worklist, innovxcareId=${innovxcareId} assigned to stableSeries.studyId for patient=${maskPhi(worklist?.patientID)}`);
            } else {
                loggerService.info(`Creating worklist entry via WorklistClient.create() for seriesId=${stableSeries?.seriesId} and patient=${maskPhi(worklist?.patientID)}`);
                const response = await WorklistService.createAndStoreServiceRequest(worklistData);
                innovxcareId = unwrapResponseBody(response)?.study?.id;

                // No study id = the images can't be linked to an order. Fail the event before any upload.
                if (!innovxcareId) {
                    throw new Error(`Backend returned no study id for seriesId=${stableSeries?.seriesId}; image push not attempted.`);
                }
                worklist?.studyUUID && (await worklistMapRepository.insertOrUpdate(innovxcareId, worklist.studyUUID));
                stableSeries.studyId = innovxcareId;
                loggerService.info(`Worklist created, innovxcareId=${innovxcareId} assigned to stableSeries.studyId for patient=${maskPhi(worklist?.patientID)}`);
            }

            // Push images only if imagePush is not explicitly false
            if (stableSeries?.imagePush !== false) {
                await imagePushHandler(stableSeries, worklist);
            } else {
                loggerService.info(`Image push skipped for seriesId ${stableSeries?.seriesId} for patient: ${maskPhi(worklist?.patientID)} as imagePush is set to false.`);
            }

            loggerService.info(`Processed seriesId ${stableSeries?.seriesId} successfully for patient ${maskPhi(worklist?.patientID)}.`);
        } catch (error) {
            loggerService.error(`Failed processing seriesId ${payload?.stableSeries?.seriesId} for patient ${maskPhi(payload?.worklist?.patientID)}: ${inspect(error)}`);
            throw error; // VERY IMPORTANT — lets parent increment retry
        }
    }
}

// Export the instance
export const OrthancStableSeriesQueue = new OrthancStableSeriesQueueClass();
