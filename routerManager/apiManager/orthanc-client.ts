/**
 * @file  orthanc-client.ts
 * @description Utilities like API wrappers for orthanc APIs.
 * @author Quest-Global
 */

import axios from 'axios';
import { CONSTANT } from '../utilities';
import { ENVIRONMENT } from '../configurationManager';

const orthancStatusURL = ENVIRONMENT.ORTHANC_STATUS_URL ?? CONSTANT.ORTHANC.STATUS_URL;

export class OrthancClient {

    /**
     * Check the health/status of the Orthanc server by sending a GET request.
     *
     * @returns `true` if the server responds with a 200 OK status, otherwise `false`
     */
    static async checkOrthancStatus() {
        try {
            const response = await axios.get(orthancStatusURL);

            return response.status === CONSTANT.STATUS_CODE.SUCCESS;
        } catch (error) {
            console.error('OrthancClient: checkOrthancStatus, Check orthanc status error : ', error);
            throw error;
        }
    }
}

