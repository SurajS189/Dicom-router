/**
 * @file  patient-client.ts
 * @description Utilities like API wrappers for patient APIs.
 * @author Quest-Global
 */

import { ENVIRONMENT } from '../configuration-manager';
import { axiosInstance, CONSTANT, loggerService, withRetry } from '../utilities';
import { PatientModel, PatientVisitModel } from '../models-manager';
import { inspect } from 'util';

const API_BASE = ENVIRONMENT.SERVER_API_URL || CONSTANT.SERVER_API_URL;

export class PatientClient {
    /**
     * Register a new patient in the system by sending patient details to the API.
     * The request is retried on failure using `withRetry`.
     *
     * @param patient - The patient information to register
     * @returns The API response data containing the registered patient details
     */
    static async registerPatient(patient: PatientModel) {
        try {
            return await withRetry(async() => {
                const response = await axiosInstance.post(`${API_BASE}/study/patient/register`,
                    { patient },
                );
                return response.data;
            }, 'registerPatient');
        } catch (error) {
            loggerService.error(`PatientClient: registerPatient, Failed to register patient: ${inspect(error)}`);
            throw error;
        }
    }

    /**
     * Create a new visit for an existing patient by sending visit details to the API.
     * The request is retried on failure using `withRetry`.
     *
     * @param visit - The visit information to create
     * @returns The API response data containing the created visit details
     */
    static async createVisit(visit: PatientVisitModel) {
        try {
            return await withRetry(async() => {
                const response = await axiosInstance.post(`${API_BASE}/study/patient/visit`,
                    { ...visit },
                );
                return response.data;
            }, 'createVisit');
        } catch (error) {
            loggerService.error(`PatientClient: createVisit, Failed to create visit: ${inspect(error)}`);
            throw error;
        }
    }

    /**
     * Cancel an existing visit by sending the visit ID to the API.
     * The request is retried on failure using `withRetry`.
     *
     * @param visitId - The ID of the visit to cancel
     * @returns The API response data containing the cancellation details
     */
    static async cancelVisit(visitId: string) {
        try {
            return await withRetry(async() => {
                const response = await axiosInstance.delete(`${API_BASE}/study/patient-visit`,
                    { data: { visitId } }
                );
                return response.data;
            }, 'cancelVisit');
        } catch (error) {
            loggerService.error(`PatientClient: cancelVisit, Failed to cancel visit: ${inspect(error)}`);
            throw error;
        }
    }
}

