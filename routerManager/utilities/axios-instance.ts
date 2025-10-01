/**
 * @file  axios-instance.ts
 * @description Custom axios with auth token and base url.
 * @author Quest-Global
 */

import axios, { AxiosInstance, type AxiosProxyConfig } from 'axios';
import { attachAuthInterceptor } from './auth-interceptor';
import { ENVIRONMENT } from '../configurationManager';
import CONSTANT from './constant';

const proxyUrl = ENVIRONMENT.HTTP_PROXY || ENVIRONMENT.HTTPS_PROXY;
const trimmedProxyUrl = proxyUrl?.trim();

let proxyConfig: AxiosProxyConfig | false = false;

if (trimmedProxyUrl) {
    try {
        const parsedUrl = new URL(trimmedProxyUrl);
        proxyConfig = {
            host: parsedUrl.hostname,
            port: Number(parsedUrl.port),
            protocol: parsedUrl.protocol.replace(':', ''),
        };
        console.log('Using proxy:', proxyConfig);
    } catch (error) {
        console.error(`Invalid proxy URL: ${trimmedProxyUrl}`, error);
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
const axiosInstance: AxiosInstance = axios.create({
    baseURL: ENVIRONMENT.SERVER_API_URL || CONSTANT.SERVER_API_URL,
    timeout: CONSTANT.SERVER_API_TIMEOUT,
    proxy: proxyConfig,
});

attachAuthInterceptor(axiosInstance);

export default axiosInstance;
