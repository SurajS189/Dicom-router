/**
 * @file [worklist-service.ts]
 * @description Handles business logic for visit creation
 */

import { WorklistClient } from '../../apiManager';
import { PatientVisitModel, ServiceRequestModel } from '../../modelsManager';
import { CONSTANT, convertKeysToSnakeCase, formatGenderForAPI } from '../../utilities';
import { PatientRepository, VisitRepository, WorklistRepository } from '../repository';

class WorklistService {
    async createAndStoreServiceRequest(orderData: ServiceRequestModel): Promise<void> {
        console.log('WorklistService.createAndStoreServiceRequest called.');
        let response;
        let patientPayload, visitPayload, localPatientId;
        try {
            const patientId = orderData?.worklist?.patientID || orderData?.patient?.id;
            const visitId = orderData?.visit?.id;
            const worklistData = orderData?.worklist;

            const existingPatient = patientId ? await PatientRepository.getByExternalId(patientId) : null;
            const existingVisit = visitId ? await VisitRepository.getByExternalId(visitId) : null;

            if (!existingPatient) {
                patientPayload = {
                    ...orderData?.patient,
                    id: undefined,
                    name: orderData?.patient?.name ?? orderData?.worklist?.patientName,
                    gender: formatGenderForAPI(orderData?.patient?.gender ?? orderData?.worklist?.patientSex) ?? undefined,
                };
            } else {
                patientPayload = {
                    ...orderData?.patient,
                    gender: formatGenderForAPI(orderData?.patient?.gender ?? existingPatient?.gender) ?? undefined,
                    id: existingPatient?.innovxcare_id,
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
                worklist: worklistData,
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
                localPatientId = await PatientRepository.insert(patientToSave);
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
                await VisitRepository.insert(visitToSave);
            }
            if (study) {
                await WorklistRepository.insert({
                    worklist: {
                        ...study,
                        studyDate: orderData?.worklist?.studyDate ?? null,
                        innovxcareId: study?.id,
                        id: orderData?.worklist?.id,
                    },
                    visit: { id: visit?.id },
                });
            }

            return response;
        } catch (err) {
            console.error('WorklistService.createAndStoreServiceRequest, Failed to store worklist:', err);
            throw err;
        }
    }

    async fetchPendingWorklists(): Promise<void> {
        try {
            console.log('WorklistService.fetchPendingWorklists called.');
            // 1. Fetch from cloud
            const response = await WorklistClient.getByStatus(CONSTANT.PACS_SYNC_STATUS.SCHEDULED);
            const convertedWorklists = convertKeysToSnakeCase(response?.data);

            // 2. Save each worklist locally
            if (Array.isArray(convertedWorklists) && convertedWorklists.length > 0) {
                await WorklistRepository.bulkInsert(convertedWorklists);
            }
            return convertedWorklists;
        } catch (err) {
            console.error('WorklistService.fetchPendingWorklists, Error :', err);
            throw err;
        }
    }

    async updateStatus(id: string, status: string, note?: string): Promise<void> {
        try {
            console.log('WorklistService.updateStatus called.');
            return WorklistRepository.updateStatusOfPendingItems(id, status, note);
        } catch (err) {
            console.error('WorklistService.updateStatus, Error :', err);
            throw err;
        }
    }
}
export default new WorklistService();
