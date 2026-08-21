/**
 * @file  auth-interceptor.ts
 * @description Attaches an interceptor to add the Authorization token to requests.
 * @author Quest-Global
 */

import { AxiosInstance, InternalAxiosRequestConfig, AxiosError } from 'axios';
// NOTE: AuthClient is imported lazily inside the interceptor (at request time) to avoid a
// module-load circular import: utilities → axios-instance → auth-interceptor → api-manager →
// orthanc-client → utilities (CONSTANT undefined). Do NOT move this to a top-level import.

/**
 * Attaches an authentication interceptor to the provided Axios instance.
 *
 * This interceptor automatically adds a Bearer token to the `Authorization` header
 * of all outgoing requests. If the token retrieval fails, the request is rejected
 * with an `AUTH_ERROR`.
 *
 * @param axiosInstance - The Axios instance to attach the interceptor to
 */
export function attachAuthInterceptor(axiosInstance: AxiosInstance): void {
    axiosInstance.interceptors.request.use(
        async(config: InternalAxiosRequestConfig) => {
            try {
                const { AuthClient } = await import('../api-manager');
                const token = await AuthClient.getToken();

                if (token) {
                    config.headers.set('Authorization', `Bearer ${token}`);
                }

                return config;
            } catch (error) {
                console.error('Error retrieving auth token: ', error);
                return Promise.reject(
                    new AxiosError('Failed to attach auth token', 'AUTH_ERROR', config)
                );
            }

        },
        (error: AxiosError) => Promise.reject(error)
    );
}
