/**
 * @file  axios-instance.ts
 * @description Custom axios with auth token and base url.
 * @author Quest-Global
 */

import axios, { AxiosInstance } from 'axios';
import { attachAuthInterceptor } from './auth-interceptor';
import { ENVIRONMENT } from '../configuration-manager';
import { ProxyAgent } from 'proxy-agent';
import CONSTANT from './constant';

const axiosOptions: any = {
    baseURL: ENVIRONMENT.SERVER_API_URL || CONSTANT.SERVER_API_URL,
    timeout: CONSTANT.SERVER_API_TIMEOUT,
    proxy: false,
};

const httpProxyUrl = ENVIRONMENT.HTTP_PROXY?.trim();
if (httpProxyUrl) {
    try {
        axiosOptions.httpAgent = new ProxyAgent(httpProxyUrl as any);
        console.log('Using HTTP proxy:', httpProxyUrl);
    } catch (err) {
        console.error('Invalid HTTP proxy:', httpProxyUrl, err);
    }
}

const httpsProxyUrl = ENVIRONMENT.HTTPS_PROXY?.trim();
if (httpsProxyUrl) {
    try {
        axiosOptions.httpsAgent = new ProxyAgent(httpsProxyUrl as any);
        console.log('Using HTTPS proxy:', ENVIRONMENT.HTTPS_PROXY);
    } catch (err) {
        console.error('Invalid HTTPS proxy:', ENVIRONMENT.HTTPS_PROXY, err);
    }
}

/**
 * Axios instance pre-configured with base API URL and timeout settings.
 *
 * - Uses `ENVIRONMENT.SERVER_API_URL` if available, otherwise falls back to a default.
 * - Applies a timeout defined in `CONSTANT.SERVER_API_TIMEOUT`.
 * - Attaches an authentication interceptor to include Bearer tokens on all requests.
 *
 * @see attachAuthInterceptor - Adds the Authorization header dynamically before each request
 */
const axiosInstance: AxiosInstance = axios.create(axiosOptions);

attachAuthInterceptor(axiosInstance);

export const axiosInstanceWithoutAuth: AxiosInstance = axios.create(axiosOptions);

export default axiosInstance;
