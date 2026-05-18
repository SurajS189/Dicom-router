/**
 * @file  [stable-series.route.ts]
 * @description The router for getting stable series
 * @author Quest-Global
 */

import express, { Request, Response } from 'express';
import { stableSeriesController } from '../controllers/index';
import { CONSTANT, loggerService } from '../../../utilities';
import { inspect } from 'util';
import { OrthancPayload } from '../../../models-manager';

/**
 * POST /
 * Route handler for receiving stable series data.
 * Validates and forwards the request data to the controller for further processing and enqueuing.
 *
 * @route POST /stableseries
 * @param {Request} req - Express request object containing the `seriesId` in the request body.
 * @param {Response} res - Express response object
 * @returns {Status Code 202} Success response indicating the request has been accepted for processing.
 * @returns {Status Code 400} Error response if the input is invalid or enqueuing fails.
 */
const getStableseries = express.Router();
export default getStableseries
    .post('/', async(req: Request, res: Response) => {
        const data: OrthancPayload = req.body;
        loggerService.info(`StableSeries.getStableseries data received:`);
        try {
            await stableSeriesController.stableSeriesReceiveData(data);
            res.status(CONSTANT.STATUS_CODE.ACCEPT).json({ message: 'Request accepted for processing' });
        } catch (error) {
            loggerService.error(`Failed to enqueue series id: ${inspect(error)}`);
            res.status(CONSTANT.STATUS_CODE.BAD_REQUEST).json({ error: 'Failed to enqueue request' });
        }
    });
