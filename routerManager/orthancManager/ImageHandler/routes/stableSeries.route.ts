/**
 * @file  [stableseries.route.ts]
 * @description The router for getting stable series
 * @author Quest-Global
 */

import express, { Request, Response } from 'express';
import { stableSeriesController } from '../controllers/index';
import { stableSeriesData } from '../types/stableSeries.type';
import { CONSTANT } from '../../../utilities';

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
        const data: stableSeriesData = req.body;
        console.log(`data received:`, data);
        try {
            await stableSeriesController.stableSeriesReceiveData(data);
            res.status(CONSTANT.STATUS_CODE.ACCEPT).json({ message: 'Request accepted for processing' });
        } catch (error) {
            console.error('Failed to enqueue series id:', error);
            res.status(CONSTANT.STATUS_CODE.BAD_REQUEST).json({ error: 'Failed to enqueue request' });
        }
    });
