/**
 * @file  server.ts
 * @description Index page to start the Fhir Server.
 * @author Quest-Global
 */

import express from 'express';
import commonFhirRoutes from './routes/common.route';
import { ENVIRONMENT } from '../../configuration-manager';
import { CONSTANT, loggerService } from '../../utilities';
import { apiKeyAuth } from '../../utilities/api-key-auth';
import { inspect } from 'util';

const app = express();
// R-05 (R1-5812): every /fhir route requires X-API-Key. Guarded here, not in the route file, to avoid a module cycle.
const requireManagerApiKey = apiKeyAuth(() => [ENVIRONMENT.MANAGER_API_KEY_HASH, ENVIRONMENT.MANAGER_API_KEY_HASH_PREVIOUS]);
const PORT: number = ENVIRONMENT.FHIR_PORT ?? CONSTANT.FHIR.PORT;

export async function startFHIRServer(): Promise<void> {

    //middleware setup
    app.use(express.json());
    app.use(express.urlencoded({ extended: true }));

    //routes
    app.get('/', (req: any, res: any) => {
        res.send('Hello from Router');
    });
    /* Route for FHIR: every /fhir route (Patient, Encounter, DiagnosticReport, ServiceRequest, Bundle) needs the key */
    if (!ENVIRONMENT.MANAGER_API_KEY_HASH) {
        loggerService.warn('MANAGER_API_KEY_HASH is not set: FHIR API-key enforcement is temporarily disabled for legacy callers.');
    }
    app.use('/fhir', requireManagerApiKey);
    app.use('/fhir', commonFhirRoutes);

    // eslint-disable-next-line no-unused-vars
    app.use((err: any, req: express.Request, res: express.Response, _next: express.NextFunction) => {
        let message = err?.message || err?.response?.message;
        const code = err.status || CONSTANT.STATUS_CODE.INTERNAL_SERVER_ERROR;
        let details = null;

        if (err.isAxiosError) {
            message = err.message || 'Axios error';
            details = err.response?.data || err.toJSON();
        } else if (err instanceof Error) {
            ({ message } = err as Error);
        }

        loggerService.error(`Unhandled error: ${inspect(err)}`);
        const responseBody = {
            message,
            ...(details && { details }),
        };
        res.status(code).json(responseBody);
    });

    const host = ENVIRONMENT.FHIR_BIND_ADDRESS;
    await new Promise<void>((resolve, reject) => {
        const server = host ? app.listen(PORT, host) : app.listen(PORT);
        server.once('listening', () => {
            loggerService.info(`FHIR Router Server listening on ${host ?? 'all interfaces'}:${PORT}`);
            resolve();
        });
        server.once('error', (error) => reject(new Error(`FHIR listener cannot bind ${host ?? 'all interfaces'}:${PORT}: ${error.message}`)));
    });

}
