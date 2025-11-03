/**
 * @file  [index.ts]
 * @description The index route for orthanc mwl manager.
 * @author Quest-Global
 */

import express, { Request, Response } from 'express';
import convertWlToDcmRoute from './mwl.route';
import { loggerService } from '../../../utilities';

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
    loggerService.info(`mwl: index get request `);
    res.json('Index Route of Orthanc MWL Manager');
});

/**
 * Delegates routing for MWL-specific operations to the convertWlToDcmRoute module.
 *
 * @route /mwl
 */
indexRouter.use('/mwl', convertWlToDcmRoute);

export default indexRouter;
