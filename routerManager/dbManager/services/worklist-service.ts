
/**
 * @file [worklist-service.ts]
 * @description Handles business logic for visit creation
 */

import { WorklistClient } from '../../apiManager';
import { ServiceRequestModel } from '../../modelsManager';
import { CONSTANT, convertKeysToSnakeCase } from '../../utilities';
import { VisitRepository, WorklistRepository } from '../repository';

class WorklistService {
    async createAndStoreServiceRequest(orderData: ServiceRequestModel): Promise<void> {
        console.log('WorklistService.createAndStoreServiceRequest called.');
        let innovxcareId: string | undefined, response;
        try {
            if (orderData?.worklist) {
                response = await WorklistClient.create(orderData?.worklist);
                innovxcareId = response?.id;
            }
            if (orderData?.exam) {
                const visit = await VisitRepository.getByExternalId(orderData?.exam?.visitId ?? '');
                orderData.exam.visitId = visit?.innovxcare_id;
                orderData.exam.worklistId = innovxcareId;
                if (orderData.exam.visitId && orderData.exam.worklistId) {
                    await WorklistClient.createVisitExam(orderData);
                }
                orderData.exam.visitId = visit?.id;
            }

            const dataToStore: ServiceRequestModel = {
                ...orderData,
                worklist: {
                    ...orderData?.worklist,
                    studyDate: orderData?.worklist?.studyDate ?? null,
                    innovxcareId,
                },
            };

            // Save locally
            await WorklistRepository.insert(dataToStore);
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
