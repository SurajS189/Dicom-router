/**
 * @file  [index.ts]
 * @description The index route for orthanc mwl manager.
 * @author Quest-Global  
 */

import express, { Request, Response } from 'express';
import convertWlToDcmRoute from './mwl.route';
import { fileURLToPath } from "url";
import { loggerService } from '../../../utilities';
const __filename = fileURLToPath(import.meta.url);
const logger = loggerService.createLogger(__filename);

const indexRouter = express.Router();

export default indexRouter
    .get('/', (req: Request, res: Response) => {
        logger.info(`mwl: index get request `)
        res.json('Index Route of Orthanc MWL Manager');}
    )
        .use('/mwl', convertWlToDcmRoute)
