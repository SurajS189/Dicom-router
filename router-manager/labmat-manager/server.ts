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

/**
 * Labmat is enabled per-site by configuring its API key hash — there is no
 * LABMAT entry in CONFIGURATION_SERVICE.SOURCES to key off. With no hash the
 * middleware rejects every request anyway, so binding the port would only
 * expose a listener that can never accept an order.
 */
export function isLabmatConfigured(): boolean {
    return Boolean(ENVIRONMENT.LABMAT_API_KEY_HASH);
}

export async function startLabmatServer(): Promise<void> {
    app.use(express.json());
    app.use(express.urlencoded({ extended: true }));

    app.get('/', (req, res) => {
        res.send('Labmat integration endpoint');
    });

    // e.g. POST /v1/labmat/orders (API key enforced inside labmatRoutes)
    app.use(BASE_PATH, labmatRoutes);


    // Express identifies an error handler by ARITY — `_next` must stay in the
    // signature or this silently becomes ordinary middleware and unhandled errors
    // stop returning the LM500 envelope. The base rule cannot tell the difference;
    // it is only active here because eslint.config.js applies js/recommended last.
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

    const host = ENVIRONMENT.LABMAT_BIND_ADDRESS;
    await new Promise<void>((resolve, reject) => {
        const server = host ? app.listen(PORT, host) : app.listen(PORT);
        server.once('listening', () => {
            loggerService.info(`Labmat Server listening on ${host ?? 'all interfaces'}:${PORT}`);
            resolve();
        });
        server.once('error', (error) => reject(new Error(`Labmat listener cannot bind ${host ?? 'all interfaces'}:${PORT}: ${error.message}`)));
    });
}
