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

/**
 * Testing purpose Only
 * Base route handler for the MWL Manager.
 * 
 * @route GET /
 * @returns {string} 200 - Returns a message indicating the index route is active
 * @returns {Error}  default - Unexpected error
 */
indexRouter.get('/', (req: Request, res: Response) => {
    logger.info(`mwl: index get request `)
    res.json('Index Route of Orthanc MWL Manager');
});

/**
 * Delegates routing for MWL-specific operations to the convertWlToDcmRoute module.
 * 
 * @route /mwl
 */
indexRouter.use('/mwl', convertWlToDcmRoute);

export default indexRouter;
