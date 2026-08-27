/**
 * @file [worklist-service.ts]
 * @description Handles business logic for visit creation
 */

import { inspect } from 'util';
import { WorklistClient } from '../../api-manager';
import { PatientVisitModel, ServiceRequestModel } from '../../models-manager';
import { CONSTANT, convertKeysToSnakeCase, formatGenderForAPI, loggerService } from '../../utilities';
import { PatientRepository, VisitRepository, WorklistRepository, WorklistsIntervalRepository } from '../repository';
import { ENVIRONMENT } from '../../configuration-manager';
import { WorklistDataQueue } from '../../orthanc-manager/mwl-manager/queues/worklist-data.queue';
import { WorklistCancelModel, WorklistQueueItem } from '../../models-manager/worklist.model';
class WorklistService {
    async createAndStoreServiceRequest(orderData: ServiceRequestModel): Promise<any> {
        loggerService.info('WorklistService.createAndStoreServiceRequest called.');
        let response;
        let patientPayload, visitPayload, localPatientId;
        try {
            const patientId = orderData?.worklist?.patientID != null ? String(orderData.worklist.patientID) : orderData?.patient?.id != null ? String(orderData.patient.id) : undefined;
            const visitId = orderData?.visit?.id;
            const { externalId: externalWorklistId, ...worklistData } = orderData?.worklist || {};

            const existingPatient = patientId ? await PatientRepository.getByExternalId(patientId) : null;
            const existingVisit = visitId ? await VisitRepository.getByExternalId(visitId) : null;

            if (!existingPatient) {
                patientPayload = {
                    ...orderData?.patient,
                    id: undefined,
                    name: orderData?.patient?.name ?? orderData?.worklist?.patientName,
                    gender: formatGenderForAPI(orderData?.patient?.gender ?? orderData?.worklist?.patientSex) ?? undefined,
                    hospitalPatientId: String(patientId),
                };
            } else {
                patientPayload = {
                    ...orderData?.patient,
                    gender: formatGenderForAPI(orderData?.patient?.gender ?? existingPatient?.gender) ?? undefined,
                    id: existingPatient?.innovxcare_id,
                    hospitalPatientId: String(patientId),
                };
            }

            if (!existingVisit) {
                visitPayload = {
                    ...orderData?.visit,
                    id: undefined,
                    visitStatus: CONSTANT.DEFAULT_VISIT_STATUS,
                };
            } else {
                visitPayload = {
                    ...orderData?.visit,
                    id: existingVisit?.innovxcare_id,
                };
            }

            const fullPayload = {
                patient: patientPayload,
                visit: visitPayload,
                // `undefined` is dropped during JSON serialization, so sources without an
                // external id (HL7, FHIR) send nothing and the backend column stays NULL.
                worklist: { ...worklistData, externalId: externalWorklistId },
            };

            response = await WorklistClient.createPatientVisitStudy(fullPayload);

            // Store locally using unified response
            const { patient, visit, study } = response?.data || {};

            if (!existingPatient) {
                const patientToSave = {
                    ...orderData?.patient,
                    innovxcareId: patient?.id,
                    id: patientId,
                };
                localPatientId = await PatientRepository.create(patientToSave);
            }

            if (!existingVisit) {
                const visitToSave: PatientVisitModel = {
                    patientVisit: {
                        ...orderData?.visit,
                        innovxcareId: visit?.id,
                        id: visitId,
                    },
                    patient: {
                        id: existingPatient ? existingPatient.id : localPatientId,
                    },
                };
                await VisitRepository.create(visitToSave);
            }
            if (study) {
                await WorklistRepository.create({
                    worklist: {
                        ...study,
                        studyDate: orderData?.worklist?.studyDate ?? null,
                        innovxcareId: study?.id,
                        id: externalWorklistId,
                    },
                    visit: { id: visit?.id },
                });
            }

            return response;
        } catch (error) {
            loggerService.error(`WorklistService.createAndStoreServiceRequest, Failed to store worklist: ${inspect(error)}`);
            throw error;
        }
    }

    async fetchPendingWorklists(): Promise<any[]> {
        try {
            loggerService.info('WorklistService.fetchPendingWorklists called.');
            // 1. Fetch from cloud
            const response = await WorklistClient.getByStatus(CONSTANT.PACS_SYNC_STATUS.NOT_STARTED);

            const raw = response?.data ?? [];
            const convertedWorklists = Array.isArray(raw)
                ? convertKeysToSnakeCase(raw)
                : [];

            // 2. Save each worklist locally
            if (convertedWorklists.length > 0) {
                await WorklistRepository.bulkInsert(convertedWorklists);
            }

            return convertedWorklists;
        } catch (error) {
            loggerService.error(`WorklistService.fetchPendingWorklists, Error: ${inspect(error)}`);
            throw error;
        }
    }

    async fetchWorklists(): Promise<void> {
        try {
            loggerService.info('WorklistService.fetchWorklists called.');


            const intervalName = ENVIRONMENT.WORKLISTS_FETCH_INTERVAL_NAME ?? 'worklists';
            const intervalRow = await WorklistsIntervalRepository.getByIntervalName(intervalName);

            const now = new Date();
            const defaultFetchStartDate = new Date(now.getTime() - CONSTANT.WORKLISTS.WORKLIST_FETCH_DEFAULT_LOOKBACK_HOURS * 60 * 60 * 1000);
            const maxFetchLookbackDate = new Date(now.getTime() - CONSTANT.WORKLISTS.WORKLIST_FETCH_MAX_LOOKBACK_DAYS * 24 * 60 * 60 * 1000);

            let fromDate: string;
            let toDate: string;

            // Debug mode - allows overriding the from/to dates via environment variables for testing purposes
            if (ENVIRONMENT.DEBUG_WORKLISTS_FETCH) {
                loggerService.warn('WorklistService: DEBUG_WORKLISTS_FETCH enabled.');

                const debugFrom = ENVIRONMENT.DEBUG_WORKLISTS_FETCH_FROM;
                const debugTo = ENVIRONMENT.DEBUG_WORKLISTS_FETCH_TO;

                const defaultFrom = maxFetchLookbackDate;
                const defaultTo = new Date(now.getTime());

                let parsedFrom: Date | null = null;
                let parsedTo: Date | null = null;

                if (debugFrom) {
                    const temp = new Date(debugFrom);
                    if (!isNaN(temp.getTime())) {
                        parsedFrom = temp;
                    } else {
                        loggerService.warn(`Invalid DEBUG_WORKLISTS_FETCH_FROM: ${debugFrom}`);
                    }
                }

                if (debugTo) {
                    const temp = new Date(debugTo);
                    if (!isNaN(temp.getTime())) {
                        parsedTo = temp;
                    } else {
                        loggerService.warn(`Invalid DEBUG_WORKLISTS_FETCH_TO: ${debugTo}`);
                    }
                }

                // Apply partial override logic
                fromDate = (parsedFrom ?? defaultFrom).toISOString();
                toDate = (parsedTo ?? defaultTo).toISOString();

                // Safety guard: prevent inverted range
                if (new Date(fromDate) > new Date(toDate)) {
                    loggerService.warn('DEBUG range invalid (from > to). Falling back to default window.');
                    fromDate = defaultFrom.toISOString();
                    toDate = defaultTo.toISOString();
                }

                loggerService.warn(`WorklistService DEBUG range → from: ${fromDate}, to: ${toDate}`);
            }

            // Normal mode - use DB interval tracking to determine from/to dates
            else {

                if (!intervalRow) {
                    fromDate = defaultFetchStartDate.toISOString();

                    await WorklistsIntervalRepository.insertOrUpdateInterval(intervalName, fromDate);
                    loggerService.info(
                        `WorklistService: No interval row found, created new with last_fetched_at = ${fromDate}`
                    );
                } else {
                    const lastFetched = new Date(intervalRow.last_fetched_at);

                    if (isNaN(lastFetched.getTime())) {
                        fromDate = defaultFetchStartDate.toISOString();
                        loggerService.warn(`WorklistService: Invalid last_fetched_at in DB (${intervalRow.last_fetched_at}), defaulting to ${fromDate}`);
                    } else {
                        const effectiveDate = lastFetched < maxFetchLookbackDate ? maxFetchLookbackDate : lastFetched > now ? now : lastFetched;
                        fromDate = effectiveDate.toISOString();

                        loggerService.info(`WorklistService: Using existing last_fetched_at from DB: ${intervalRow.last_fetched_at}, effective fromDate: ${fromDate}`);
                    }
                }

                // minus 2 seconds safety window
                toDate = new Date(now.getTime() - 2 * 1000).toISOString();
            }

            // Fetch worklists using fromDate/toDate
            const response = await WorklistClient.getWorklists(fromDate, toDate);

            const raw = response?.data ?? [];
            const convertedWorklists: WorklistQueueItem[] = Array.isArray(raw)
                ? convertKeysToSnakeCase(raw)
                : [];

            loggerService.warn(`WorklistService: Fetched ${convertedWorklists.length} worklists from ${fromDate} to ${toDate}.`);
            loggerService.warn(`convertedWorklists: ${JSON.stringify(convertedWorklists)}`);

            // 2. Save each worklist locally
            if (convertedWorklists.length > 0) {
                await WorklistRepository.bulkInsert(convertedWorklists);
                for (const item of convertedWorklists) {
                    await WorklistDataQueue.enqueue(item);
                }
            }

            // Update last fetch time to toDate only on normal mode.
            if (!ENVIRONMENT.DEBUG_WORKLISTS_FETCH) {
                await WorklistsIntervalRepository.updateLastFetchedAt(intervalName, toDate);
            }

            return;
        } catch (error) {
            loggerService.error(`WorklistService.fetchWorklists Error: ${inspect(error)}`);
            throw error;
        }
    }

    async cancelOrder(data: WorklistCancelModel): Promise<void> {
        try {
            loggerService.info('WorklistService.cancelOrder called.');

            let { worklistId } = data.cancelOrder;
            const { patientId, visitId } = data.cancelOrder;
            const existingPatient = patientId ? await PatientRepository.getByExternalId(patientId) : null;
            if (!existingPatient) {
                loggerService.warn(`WorklistService.cancelOrder: No patient found with ID ${patientId}`);
                throw new Error(`No patient found with ID ${patientId}`);
            }
            const existingPatientVisit = visitId ? await VisitRepository.getByExternalId(visitId) : null;
            if (!existingPatientVisit) {
                loggerService.warn(`WorklistService.cancelOrder: No visit found with ID ${visitId} for patient ID ${patientId}`);
                throw new Error(`No visit found with ID ${visitId} for patient ID ${patientId}`);
            }
            const existingWorklist = worklistId ? await WorklistRepository.getByExternalId(worklistId) : null;
            if (existingWorklist) {
                worklistId = existingWorklist?.innovxcare_id ?? worklistId;
            } else {
                loggerService.warn(`WorklistService.cancelOrder: No worklist found with ID ${worklistId} for patient ID ${patientId} and visit ID ${visitId}`);
                throw new Error(`No worklist found with ID ${worklistId} for patient ID ${patientId} and visit ID ${visitId}`);
            }

            const payload = { isDeleted: true };
            loggerService.info(`WorklistService.cancelOrder: Sending cancel request for worklist ID ${worklistId}, patient ID ${patientId}, visit ID ${visitId}`);
            const response = await WorklistClient.updateWorklistById(worklistId ?? '', payload);
            const worklistIdToUpdate = response?.data?.deletedWorklist ?? null;
            const deactivatedVisitId = response?.data?.deactivated?.patientVisit?.[0]?.id ?? null;

            if (worklistIdToUpdate) {
                await WorklistRepository.updateWorklist(existingWorklist.id ?? '', {
                    isDeleted: true,
                });
            }

            const existingVisit = deactivatedVisitId ? await VisitRepository.getByInnovxcareId(deactivatedVisitId) : null;
            if (existingVisit) {
                await VisitRepository.updateVisit(existingVisit?.id ?? '', {
                    isActive: false,
                });
            }
            return response;
        } catch (error) {
            loggerService.error(`WorklistService.cancelOrder Error: ${inspect(error)}`);
            throw error;
        }
    }

    async updateStatus(id: string, status: string, note?: string): Promise<void> {
        try {
            loggerService.info('WorklistService.updateStatus called.');
            return WorklistRepository.updateStatusOfPendingItems(id, status, note);
        } catch (error) {
            loggerService.error(`WorklistService.updateStatus, Error: ${inspect(error)}`);
            throw error;
        }
    }
}
export default new WorklistService();
