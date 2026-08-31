/**
 * @file  worklist-client.ts
 * @description Utilities like API wrappers for worklist APIs.
 * @author Quest-Global
 */

import { inspect } from 'util';
import { ENVIRONMENT } from '../configuration-manager';
import { ServiceRequestModel, WorklistModel } from '../models-manager';
import { axiosInstance, CONSTANT, loggerService, withRetry } from '../utilities';
import { WorklistUpdateModel } from '../models-manager/worklist.model';
import { ReportDeliveryModel, ReportDeliveryRecord } from '../models-manager/report-delivery.model';

const API_BASE = ENVIRONMENT.SERVER_API_URL || CONSTANT.SERVER_API_URL;

export class WorklistClient {
    /**
         * Fetch worklists from the server within the specified date range.
         *
         * @param {string} from - The start date for fetching worklists (ISO format).
         * @param {string} to - The end date for fetching worklists (ISO format).
         * @returns {Promise<any>} A promise that resolves to the fetched worklists data.
         */
    static async getWorklists(from: string, to: string) {
        loggerService.info('WorklistClient: getWorklists called.');
        try {
            return await withRetry(async() => {
                const response = await axiosInstance.get(`${API_BASE}/study/worklists`, {
                    params: { from, to },
                });
                return response.data;
            }, 'getWorklists');
        } catch (error) {
            loggerService.error(`WorklistClient: getWorklists, Failed to get worklists: ${inspect(error)}`);
            throw error;
        }
    }
    /**
     * Update the status of a worklist item by its ID.
     * Sends a PUT request to the API with the worklist ID and new status.
     * Retries the request on failure using `withRetry`.
     *
     * @param worklistId - The unique identifier of the worklist item
     * @param status - The new status to assign to the worklist item
     * @returns The API response data confirming the update
     */
    static async updateStatusById(worklistId: string, status: string) {
        loggerService.info('WorklistClient: updateStatusById called.');
        try {
            return await withRetry(async() => {
                const response = await axiosInstance.put(`${API_BASE}/study/update/${worklistId}/${status}`, {}
                );
                return response.data;
            }, 'updateStatusById');
        } catch (error) {
            loggerService.error(`WorklistClient: updateStatusById, Failed to update worklist status by id: ${inspect(error)}`);
            throw error;
        }
    }

    /**
     * Retrieve worklist items filtered by status with an optional limit.
     * Sends a GET request to the API and retries on failure using `withRetry`.
     *
     * @param status - The status to filter worklist items by
     * @param limit - The maximum number of results to return (as a string)
     * @returns The API response data containing matching worklist items
     */
    static async getByStatus(status: string) {
        loggerService.info('WorklistClient: getByStatus called.');
        try {
            return await withRetry(async() => {
                const response = await axiosInstance.get(`${API_BASE}/study/status`, {
                    params: { status }
                });
                return response.data;
            }, 'getByStatus');
        } catch (error) {
            loggerService.error(`WorklistClient: getByStatus, Failed to get worklist by status: ${inspect(error)}`);
            throw error;
        }
    }

    /**
     * Create a new worklist item using the provided service request data.
     * Sends a POST request to the API and retries on failure using `withRetry`.
     *
     * @param worklist - The service request model containing worklist details
     * @returns The API response data containing the created worklist item
     */
    static async create(worklist: WorklistModel) {
        loggerService.info('WorklistClient: create called.');
        try {
            return await withRetry(async() => {
                const response = await axiosInstance.post(`${API_BASE}/study/`,
                    { ...worklist }
                );
                return response.data;
            }, 'worklistCreate');
        } catch (error) {
            loggerService.error(`WorklistClient: create, Failed to create worklist: ${inspect(error)}`);
            throw error;
        }
    }

    /**
     * Update a worklist item by its ID using the provided worklist data.
     * Sends a PUT request to the API and retries on failure using `withRetry`.
     *
     * @param id - The worklist id.
     * @param payload - The worklist model containing updated worklist details
     * @returns The API response data confirming the update
     */
    static async updateWorklistById(id: string, payload: WorklistUpdateModel) {
        loggerService.info('WorklistClient: updateWorklistById called.');
        if (typeof id !== 'string' || id.trim().length === 0) {
            throw new Error('WorklistClient: updateWorklistById, Worklist ID must be a non-empty string.');
        }
        try {
            return await withRetry(async() => {
                const response = await axiosInstance.put(`${API_BASE}/study/worklist/${id}`, payload);
                return response.data;
            }, 'updateWorklistById');
        } catch (error) {
            loggerService.error(`WorklistClient: updateWorklistById, Failed to update worklist by id: ${inspect(error)}`);
            throw error;
        }
    }

    /**
     * Create a new serviceRequest item using the provided service request data.
     * Sends a POST request to the API and retries on failure using `withRetry`.
     *
     * @param serviceRequest - The service request model containing serviceRequest details
     * @returns The API response data containing the created serviceRequest item
     */
    static async createPatientVisitStudy(serviceRequest: ServiceRequestModel) {
        loggerService.info('WorklistClient: createPatientVisitStudy called.');
        try {
            return await withRetry(async() => {
                const response = await axiosInstance.post(`${API_BASE}/study/patient/visit-study`,
                    { ...serviceRequest }
                );
                return response.data;
            }, 'createPatientVisitStudy');
        } catch (error) {
            loggerService.error(`WorklistClient: createPatientVisitStudy, Failed to create visit exam: ${inspect(error)}`);
            throw error;
        }
    }

    /**
     * Record ONE report-delivery attempt (success or failure) for audit.
     *
     * Called from the delivery-audit queue, NOT inline after the upload — see
     * ReportDeliveryQueue for why that separation matters.
     *
     * @param delivery - the attempt to record
     */
    static async recordReportDelivery(delivery: ReportDeliveryModel) {
        loggerService.info(`WorklistClient: recordReportDelivery called for ${delivery.worklistId} (${delivery.status}).`);
        try {
            return await withRetry(async() => {
                const response = await axiosInstance.post(`${API_BASE}/study/report-delivery`, { ...delivery });

                // A 2xx is NOT proof the row was written. The backend's dicom router ends
                // with a catch-all `.use('/', (req, res) => res.sendStatus(200))`, so a
                // server that predates this endpoint answers 200 with the body "OK" and
                // persists nothing. Trusting that would silently lose the audit row — and
                // the duplicate guard reads that same trail, so the next run would re-upload
                // a report the vendor already has. Assert on the created record instead.
                const created = response.data?.data;
                if (!created?.id) {
                    throw new Error(`report-delivery not persisted for worklist ${delivery.worklistId}: backend returned HTTP ${response.status} without a record (is the endpoint deployed?)`);
                }
                return response.data;
            }, 'recordReportDelivery');
        } catch (error) {
            loggerService.error(`WorklistClient: recordReportDelivery, Failed to record delivery: ${inspect(error)}`);
            throw error;
        }
    }

    /**
     * Every recorded delivery attempt for a worklist, newest first.
     * Used to decide whether a report has ALREADY been delivered, so we do not
     * re-upload it to the external system.
     */
    static async getReportDeliveries(worklistId: string): Promise<ReportDeliveryRecord[]> {
        loggerService.info(`WorklistClient: getReportDeliveries called for ${worklistId}.`);
        try {
            return await withRetry(async() => {
                const response = await axiosInstance.get(`${API_BASE}/study/report-delivery/${worklistId}`);
                return Array.isArray(response.data) ? response.data : [];
            }, 'getReportDeliveries');
        } catch (error) {
            loggerService.error(`WorklistClient: getReportDeliveries, Failed to fetch deliveries: ${inspect(error)}`);
            throw error;
        }
    }
}
