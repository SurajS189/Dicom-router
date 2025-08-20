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

/**
 * GET /
 * Base route handler for the Orthanc Image Handler.
 *
 * @route GET /
 * @param {Request} req - Express request object
 * @param {Response} res - Express response object
 * @returns {string} Success message indicating index route is active
 */
indexRouter.get('/', (req: Request, res: Response) => {
        logger.info('orthanc: GET request', { id: req.params?.id });
        res.json('Index Route of Orthanc Image Handler');
    });

/**
 * Mounts the /stableseries route on the index router.
 *
 * @route /stableseries
 */
indexRouter.use('/stableseries', stableSeriesRoute);

export default indexRouter;
