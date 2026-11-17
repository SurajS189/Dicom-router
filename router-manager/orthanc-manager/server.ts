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

const app = express();
const PORT = ENVIRONMENT.ORTHANC_MANAGER_PORT ?? CONSTANT.ORTHANC.PORT;

export async function startOrthancServer(): Promise<void> {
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

    // For the purpose of testing controllers.
    app.use('/orthanc-mwl', orthancMWLManagerRoutes);

    // R-12: only Orthanc on this host calls this API, so it listens on loopback unless configured otherwise.
    const host = ENVIRONMENT.ORTHANC_MANAGER_BIND_ADDRESS || '127.0.0.1';
    app.listen(PORT, host, () => {
        loggerService.info(`Orthanc Router Server listening on ${host}:${PORT}`);
    });
}
