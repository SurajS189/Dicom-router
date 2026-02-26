/**
 * @file  [server.ts]
 * @description Index page to start the Orthanc Manager.
 * @author Quest-Global
 */

import express from 'express';
import orthancImageHandlerRoutes from './ImageHandler/routes/index';
import orthancMWLManagerRoutes from './MWLManager/routes/index';
import './OrthancStarterStop/starterStoper';
import './MWLManager/workers/retrieveWorklistData.worker';
import '../reportsManager/workers/retrieve-reports.worker';
import { ENVIRONMENT } from '../configurationManager';
import { CONSTANT, loggerService } from '../utilities';

const app = express();
const PORT = parseInt(ENVIRONMENT.ORTHANC_MANAGER_PORT ?? CONSTANT.ORTHANC.PORT, 10) || CONSTANT.ORTHANC.PORT;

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

    app.listen(PORT, () => {
        loggerService.info(`Orthanc Router Server listening on port ${PORT}`);
    });
}
