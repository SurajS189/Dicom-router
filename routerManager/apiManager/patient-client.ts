/**
 * @file  patient-client.ts
 * @description Utilities like API wrappers for patient APIs.
 * @author Quest-Global
 */

import { ENVIRONMENT } from '../configurationManager';
import { axiosInstance, CONSTANT, withRetry } from '../utilities';
import { PatientModel } from '../hl7Manager/types/create.patient.model';
import { VisitModel } from '../hl7Manager/types/create.visit.model';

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
            console.error('PatientClient: registerPatient, Failed to register patient: ', error);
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
    static async createVisit(visit: VisitModel) {
        try {
            return await withRetry(async() => {
                const response = await axiosInstance.post(`${API_BASE}/study/patient/visit`,
                    { ...visit },
                );
                return response.data;
            }, 'createVisit');
        } catch (error) {
            console.error('PatientClient: createVisit, Failed to create visit: ', error);
            throw error;
        }
    }
}

