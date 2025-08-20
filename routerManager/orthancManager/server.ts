/**
 * @file  [server.ts]
 * @description Index page to start the Orthanc Manager.
 * @author Quest-Global  
 */

import express from 'express';
import orthancImageHandlerRoutes from './ImageHandler/routes/index';
import orthancMWLManagerRoutes from './MWLManager/routes/index'
import '../S3Manager/workers/stableSeries.worker';
import '../S3Manager/workers/retryS3Upload.worker';
import './OrthancStarterStop/starterStoper'
import './MWLManager/workers/retriveWorklistData.worker'
import { ENVIRONMENT } from '../configurationManager';
import { fileURLToPath } from "url";
import { loggerService } from '../utilities';
const __filename = fileURLToPath(import.meta.url);
const logger = loggerService.createLogger(__filename);


const app = express();
const PORT = parseInt(ENVIRONMENT.ORTHANC_MANAGER_PORT ?? "3500", 10) || 3500;

export async function startOrthancServer(): Promise<void> {

  //middleware setup
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));

  //routes
  app.get('/', (req: any, res: any) => {
    res.send('Orthanc Manager Router Path.');
  });

  // Routes for orthanc image handler.
  app.use('/orthanc-handler', orthancImageHandlerRoutes);

  // For the purpose of testing controllers.
  app.use('/orthanc-mwl', orthancMWLManagerRoutes);

  app.listen(PORT, () => {
    logger.info(`Orthanc Router Server listening on port ${PORT}`);
  });

}