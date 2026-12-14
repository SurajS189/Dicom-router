/**
 * @file  [server.ts]
 * @description Index page to start the Orthanc Manager.
 * @author Quest-Global
 */

import express from 'express';
import orthancImageHandlerRoutes from './image-handler/routes/index';
import orthancMWLManagerRoutes from './mwl-manager/routes/index';
import './orthanc-starter-stop/starter-stoper';
import './mwl-manager/workers/retrieve-worklist-data.worker';
import '../reports-manager/workers/retrieve-reports.worker';
import { ENVIRONMENT } from '../configuration-manager';
import { CONSTANT, loggerService } from '../utilities';
import { apiKeyAuth } from '../utilities/api-key-auth';

const app = express();
// R-04 (R1-5812): callers of the manager API must send X-API-Key.
const requireManagerApiKey = apiKeyAuth(() => [ENVIRONMENT.MANAGER_API_KEY_HASH, ENVIRONMENT.MANAGER_API_KEY_HASH_PREVIOUS]);
const PORT = ENVIRONMENT.ORTHANC_MANAGER_PORT ?? CONSTANT.ORTHANC.PORT;

export async function startOrthancServer(): Promise<void> {
    if (!ENVIRONMENT.MANAGER_API_KEY_HASH) {
        loggerService.warn('MANAGER_API_KEY_HASH is not set: /orthanc-mwl API-key enforcement is temporarily disabled for legacy callers.');
    }
    //middleware setup
    app.use(express.json());
    app.use(express.urlencoded({ extended: true }));

    //routes
    app.get('/', (req: any, res: any) => {
        res.send('Orthanc Manager Router Path.');
    });

    app.get('/health', (req: any, res: any) => {
        res.send('Router is healthy.');
    });

    // Routes for orthanc image handler.
    app.use('/orthanc-handler', orthancImageHandlerRoutes);

    // For the purpose of testing controllers. Requires X-API-Key (R-04, R1-5812).
    app.use('/orthanc-mwl', requireManagerApiKey, orthancMWLManagerRoutes);

    // R-12: only Orthanc on this host calls this API, so it listens on loopback unless configured otherwise.
    const host = ENVIRONMENT.ORTHANC_MANAGER_BIND_ADDRESS || '127.0.0.1';
    await new Promise<void>((resolve, reject) => {
        const server = app.listen(PORT, host);
        server.once('listening', () => {
            loggerService.info(`Orthanc Router Server listening on ${host}:${PORT}`);
            resolve();
        });
        server.once('error', (error) => reject(new Error(`Orthanc manager cannot bind ${host}:${PORT}: ${error.message}`)));
    });
}
