/**
 * @file  report-client.ts
 * @description Utilities like API wrappers for report APIs.
 * @author Quest-Global
 */

import { inspect } from 'util';
import { ENVIRONMENT } from '../configuration-manager';
import { axiosInstance, CONSTANT, loggerService, withRetry } from '../utilities';
import { DiagnosticReport } from 'fhir/r4';
import { axiosInstanceWithoutAuth } from '../utilities/axios-instance';

const API_BASE = ENVIRONMENT.SERVER_API_URL || CONSTANT.SERVER_API_URL;

export class ReportClient {
    /**
     * Fetch reports from the server within the specified date range.
     *
     * @param {string} from - The start date for fetching reports (ISO format).
     * @param {string} to - The end date for fetching reports (ISO format).
     * @returns {Promise<any>} A promise that resolves to the fetched reports data.
     */
    static async getReports(from: string, to: string) {
        loggerService.info('ReportClient: getReports called.');
        try {
            return await withRetry(async() => {
                const response = await axiosInstance.get(`${API_BASE}/study/reports`, {
                    params: { from, to },
                });
                return response.data;
            }, 'getReports');
        } catch (error) {
            loggerService.error(`ReportClient: getReports, Failed to get reports for range ${from} - ${to} status: ${inspect(error)}`);
            throw error;
        }
    }

    /**
     * Fetch signed download URLs for a specific report version.
     *
     * @param {string} reportVersionId - The ID of the report version.
     * @returns {Promise<any>} A promise resolving to the signed URLs result.
     */
    static async getDownloadUrlsByVersion(reportVersionId: string) {
        loggerService.info('ReportClient: getDownloadUrlsByVersion called.');

        try {
            return await withRetry(async() => {
                const response = await axiosInstance.get(`${API_BASE}/study/report-version/${reportVersionId}/download-urls`);
                return response.data;
            }, 'getDownloadUrlsByVersion');
        } catch (error) {
            loggerService.error(`ReportClient: Failed to get download URLs for version ${reportVersionId}: ${inspect(error)}`);
            throw error;
        }
    }

    /**
     * Send a DiagnosticReport resource to the specified FHIR API endpoint.
     *
     * @param {string} apiurl - The URL of the FHIR API endpoint.
     * @param {DiagnosticReport} payload - The DiagnosticReport resource to send.
     * @returns {Promise<any>} A promise that resolves to the response data from the FHIR API.
     */
    static async sendReportToFHIRApi(apiurl: string, payload: DiagnosticReport) {
        loggerService.info('ReportClient: sendReportToFHIRApi called.');
        try {
            return await withRetry(async() => {
                const response = await axiosInstanceWithoutAuth.post(`${apiurl}`, payload);
                return response.data;
            }, 'sendReportToFHIRApi');
        } catch (error) {
            loggerService.error(`ReportClient: sendReportToFHIRApi, Failed to send report to FHIR API: ${inspect(error)}`);
            throw error;
        }
    }
}
