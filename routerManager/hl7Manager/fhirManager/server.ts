/**
 * @file  server.ts
 * @description Index page to start the Fhir Server.
 * @author Quest-Global
 */

import express from 'express';
import commonFhirRoutes from './routes/common.route';
import { ENVIRONMENT } from '../../configurationManager';
import { CONSTANT, loggerService } from '../../utilities';
import { inspect } from 'util';

const app = express();
const PORT: number = parseInt(ENVIRONMENT.FHIR_PORT ?? CONSTANT.FHIR.PORT, CONSTANT.STRING_BASE) || Number(CONSTANT.FHIR.PORT);

export async function startFHIRServer(): Promise<void> {

    //middleware setup
    app.use(express.json());
    app.use(express.urlencoded({ extended: true }));

    //routes
    app.get('/', (req: any, res: any) => {
        res.send('Hello from Router');
    });
    /* Route for FHIR */
    app.use('/fhir', commonFhirRoutes);

    app.use((err: any, req: express.Request, res: express.Response) => {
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
