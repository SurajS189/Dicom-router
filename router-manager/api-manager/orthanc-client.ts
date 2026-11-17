/**
 * @file  orthanc-client.ts
 * @description Utilities like API wrappers for orthanc APIs.
 * @author Quest-Global
 */

import axios from 'axios';
import { CONSTANT, loggerService } from '../utilities';
import { ENVIRONMENT } from '../configuration-manager';
import { inspect } from 'util';

const orthancStatusURL = ENVIRONMENT.ORTHANC_STATUS_URL ?? CONSTANT.ORTHANC.STATUS_URL;

// Orthanc's REST API requires authentication (R-02, R1-5802).
const orthancHttp = axios.create({
    auth: ENVIRONMENT.ORTHANC_API_USERNAME && ENVIRONMENT.ORTHANC_API_PASSWORD
        ? { username: ENVIRONMENT.ORTHANC_API_USERNAME, password: ENVIRONMENT.ORTHANC_API_PASSWORD }
        : undefined,
});

export class OrthancClient {
    /**
     * Check the health/status of the Orthanc server by sending a GET request.
     *
     * @returns `true` if the server responds with a 200 OK status, otherwise `false`
     */
    static async checkOrthancStatus() {
        try {
            const response = await orthancHttp.get(`${orthancStatusURL}/system`);

            return response.status === CONSTANT.STATUS_CODE.SUCCESS;
        } catch (error) {
            loggerService.error(`OrthancClient: checkOrthancStatus, Check orthanc status error: ${inspect(error)}`);
            throw error;
        }
    }

    /**
     * Fetch all study IDs from the Orthanc server.
     *
     * Sends a GET request to `/studies` and returns an array of study identifiers.
     *
     * @returns {Promise<string[]>} A list of study IDs stored in Orthanc.
     */
    static async fetchStudies() {
        try {
            const { data: studyIds } = await orthancHttp.get(`${orthancStatusURL}/studies`);

            return studyIds;
        } catch (error) {
            loggerService.error(`OrthancClient: fetchStudies, Fetch studies error: ${inspect(error)}`);
            throw error;
        }
    }

    /**
     * Fetch detailed information for a specific study from the Orthanc server.
     *
     * Sends a GET request to `/studies/{studyId}` and returns metadata.
     *
     * @param {string} studyId - The Orthanc study identifier.
     * @returns {Promise<object>} The study metadata object returned by Orthanc.
     */
    static async fetchStudyDetails(studyId: string) {
        try {
            const { data: study } = await orthancHttp.get(`${orthancStatusURL}/studies/${studyId}`);

            return study;
        } catch (error) {
            loggerService.error(`OrthancClient: fetchStudyDetails, Fetch studies error: ${inspect(error)}`);
            throw error;
        }
    }

    /**
     * Delete a specific study from the Orthanc server.
     *
     * Sends a DELETE request to `/studies/{studyId}` which removes the study.
     *
     * @param {string} studyId - The Orthanc study identifier to delete.
     * @returns {Promise<void>}=
     */
    static async deleteStudy(studyId: any) {
        try {
            await orthancHttp.delete(`${orthancStatusURL}/studies/${studyId}`);
        } catch (error) {
            loggerService.error(`OrthancClient: deleteStudies, Delete studies error: ${inspect(error)}`);
            throw error;
        }
    }
}
