/**
 * @file  [index.ts]
 * @description The index route for orthanc image handler
 * @author Quest-Global  
 */

import express, { Request, Response } from 'express';
import stableSeriesRoute from './stableSeries.route';
import { fileURLToPath } from "url";
import { loggerService } from '../../../utilities';
const __filename = fileURLToPath(import.meta.url);
const logger = loggerService.createLogger(__filename);
const indexRouter = express.Router();

export default indexRouter
    .get('/', (req: Request, res: Response) => {
        logger.info('orthanc: GET request', { id: req.params?.id });
        res.json('Index Route of Orthanc Image Handler');
    }
    )
    .use('/stableseries', stableSeriesRoute)
