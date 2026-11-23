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
// R-05 (R1-5812): the Patient API requires X-API-Key. Guarded here, not in the route file, to avoid a module cycle.
const requireManagerApiKey = apiKeyAuth(() => ENVIRONMENT.MANAGER_API_KEY_HASH);
const PORT: number = ENVIRONMENT.FHIR_PORT ?? CONSTANT.FHIR.PORT;

export async function startFHIRServer(): Promise<void> {

    //middleware setup
    app.use(express.json());
    app.use(express.urlencoded({ extended: true }));

    //routes
    app.get('/', (req: any, res: any) => {
        res.send('Hello from Router');
    });
    /* Route for FHIR */
    app.use('/fhir/r4/Patient', requireManagerApiKey);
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

    app.listen(PORT, () => {
        loggerService.info(`FHIR Router Server listening on port ${PORT}`);
    });

}
