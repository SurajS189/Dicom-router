/**
 * @file  axios-instance.ts
 * @description Custom axios with auth token and base url.
 * @author Quest-Global  
 */

import axios, { AxiosInstance } from 'axios';
import { attachAuthInterceptor } from './auth-interceptor';
import { ENVIRONMENT } from '../configurationManager';
import CONSTANT from './constant';

/**
 * Axios instance pre-configured with base API URL and timeout settings.
 * 
 * - Uses `ENVIRONMENT.SERVER_API_URL` if available, otherwise falls back to a default.
 * - Applies a timeout defined in `CONSTANT.SERVER_API_TIMEOUT`.
 * - Attaches an authentication interceptor to include Bearer tokens on all requests.
 *
 * @see attachAuthInterceptor - Adds the Authorization header dynamically before each request
 */
const axiosInstance: AxiosInstance = axios.create({
    baseURL: ENVIRONMENT.SERVER_API_URL || CONSTANT.SERVER_API_URL,
    timeout: CONSTANT.SERVER_API_TIMEOUT,
});

attachAuthInterceptor(axiosInstance);

export default axiosInstance;
