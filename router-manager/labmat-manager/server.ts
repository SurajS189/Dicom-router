/**
 * @file  server.ts
 * @description Starts the Labmat ingestion server (Endpoint A).
 */

import express from 'express';
import labmatRoutes from './routes';
import { ENVIRONMENT } from '../configuration-manager';
import { CONSTANT, loggerService } from '../utilities';
import { inspect } from 'util';

const app = express();
const PORT: number = ENVIRONMENT.LABMAT_PORT ?? CONSTANT.LABMAT.PORT;
const BASE_PATH = `${CONSTANT.LABMAT.VERSION_PATH}${CONSTANT.LABMAT.MOUNT_PATH}`; // /v1/labmat

export async function startLabmatServer(): Promise<void> {
    app.use(express.json());
    app.use(express.urlencoded({ extended: true }));
    // eslint-disable-next-line no-unused-vars
    app.use((err: any, req: express.Request, res: express.Response, _next: express.NextFunction) => {
        loggerService.error(`Labmat Server: unhandled error: ${inspect(err)}`);
        const code = err?.status || CONSTANT.STATUS_CODE.INTERNAL_SERVER_ERROR;
        res.status(code).json({
            status: CONSTANT.LABMAT.RESPONSE.ERROR,
            code: CONSTANT.LABMAT.ERRORS.INTERNAL.code,
            message: CONSTANT.LABMAT.ERRORS.INTERNAL.message,
        });
    });
    app.get('/', (req, res) => {
        res.send('Labmat integration endpoint');
    });


    // e.g. POST /v1/labmat/orders (API key enforced inside labmatRoutes)
    app.use(BASE_PATH, labmatRoutes);

    
        
    app.listen(PORT, () => {
        loggerService.info(`Labmat Server listening on port ${PORT}`);
    });
}
