/**
 * @file  worklist-client.ts
 * @description Utilities like API wrappers for worklist APIs.
 * @author Quest-Global
 */

import { ENVIRONMENT } from '../configurationManager';
import { ServiceRequestModel, WorklistModel } from '../modelsManager';
import { axiosInstance, CONSTANT, withRetry } from '../utilities';

const API_BASE = ENVIRONMENT.SERVER_API_URL || CONSTANT.SERVER_API_URL;

export class WorklistClient {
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
        console.log('WorklistClient: updateStatusById called.');
        try {
            return await withRetry(async() => {
                const response = await axiosInstance.put(`${API_BASE}/study/update/${worklistId}/${status}`, {}
                );
                return response.data;
            }, 'updateStatusById');
        } catch (error) {
            console.error('WorklistClient: updateStatusById, Failed to update worklist status by id: ', error);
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
        console.log('WorklistClient: getByStatus called.');
        try {
            return await withRetry(async() => {
                const response = await axiosInstance.get(`${API_BASE}/study/status`, {
                    params: { status }
                });
                return response.data;
            }, 'getByStatus');
        } catch (error) {
            console.error('WorklistClient: getByStatus, Failed to get worklist by status: ', error);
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
        console.log('WorklistClient: create called.');
        try {
            return await withRetry(async() => {
                const response = await axiosInstance.post(`${API_BASE}/study/`,
                    { ...worklist }
                );
                return response.data;
            }, 'worklistCreate');
        } catch (error) {
            console.error('WorklistClient: create, Failed to create worklist: ', error);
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
    static async createVisitExam(serviceRequest: ServiceRequestModel) {
        console.log('WorklistClient: createVisitExam called.');
        try {
            return await withRetry(async() => {
                const response = await axiosInstance.post(`${API_BASE}/study/patient/exam`,
                    { exam: { ...serviceRequest?.exam } }
                );
                return response.data;
            }, 'createVisitExam');
        } catch (error) {
            console.error('WorklistClient: createVisitExam, Failed to create visit exam: ', error);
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
        console.log('WorklistClient: createPatientVisitStudy called.');
        try {
            return await withRetry(async() => {
                const response = await axiosInstance.post(`${API_BASE}/study/patient/visit-study`,
                    { ...serviceRequest }
                );
                return response.data;
            }, 'createPatientVisitStudy');
        } catch (error) {
            console.error('WorklistClient: createPatientVisitStudy, Failed to create visit exam: ', error);
            throw error;
        }
    }
}

