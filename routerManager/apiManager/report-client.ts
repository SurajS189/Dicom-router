/**
 * @file  REPORT-client.ts
 * @description Utilities like API wrappers for report APIs.
 * @author Quest-Global
 */

import { inspect } from 'util';
import { ENVIRONMENT } from '../configurationManager';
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
                const response = await axiosInstance.get(`${API_BASE}/study/attachments`, {
                    params: { from, to },
                });
                return response.data;
            }, 'getReports');
        } catch (error) {
            loggerService.error(`ReportClient: getReports, Failed to get worklist by status: ${inspect(error)}`);
            throw error;
        }
    }

    /**
     * Fetch signed download URLs for the given S3 locations.
     *
     * @param {string[]} locations - Array of S3 object keys/paths.
     * @returns {Promise<any>} A promise resolving to the signed URLs result.
     */
    static async getDownloadUrls(locations: string[]) {
        loggerService.info('ReportClient: getDownloadUrls called.');

        try {
            return await withRetry(async() => {
                const response = await axiosInstance.post(`${API_BASE}/study/download-urls`, { locations });
                return response.data;
            }, 'getDownloadUrls');
        } catch (error) {
            loggerService.error(`ReportClient: getDownloadUrls, Failed to get download URLs: ${inspect(error)}`);
            throw error;
        }
    }

    static async sendReportToFHIRApi(apiurl: string, payload: DiagnosticReport) {
        loggerService.info('ReportClient: sendReportToFHIRApi called.');
        try {
            return await withRetry(async() => {
                const response = await axiosInstanceWithoutAuth.post(`${apiurl}`, { payload });
                return response.data;
            }, 'sendReportToFHIRApi');
        } catch (error) {
            loggerService.error(`ReportClient: sendReportToFHIRApi, Failed to send report to FHIR API: ${inspect(error)}`);
            throw error;
        }
    }
}
