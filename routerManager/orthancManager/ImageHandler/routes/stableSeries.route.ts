/**
 * @file  [stableseries.route.ts]
 * @description The router for getting stable series
 * @author Quest-Global
 */

import express, { Request, Response } from 'express';
import { stableSeriesController } from '../controllers/index';
import { stableSeriesData } from '../types/stableSeries.type';
import { CONSTANT, loggerService } from '../../../utilities';
import { inspect } from 'util';
import { WorklistModel } from '../../../modelsManager/worklist.model';
import { WorklistClient } from '../../../apiManager/worklist-client';

type OrthancPayload = {
    stableSeries: stableSeriesData;
    worklist: WorklistModel;
};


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

        const payload: OrthancPayload = req.body;
        const { stableSeries, worklist } = payload;
        loggerService.info(`data received: ${inspect(stableSeries)}`);
        try {
            let innovxcareId: string | undefined;
            let response: any;

            const accession = (worklist.ascensionNumber || '').toString();

            if (accession.startsWith('SparkID_')) {
                loggerService.info(`Accession '${accession}' recognized as Spark-origin. Skipping worklist creation.`);
            } else {
                // create worklist entry via API client
                loggerService.info('Creating worklist entry via WorklistClient.create()');
                response = await WorklistClient.create(worklist);
                innovxcareId = response?.id;
                if (innovxcareId) {
                    stableSeries.studyId = innovxcareId;
                    loggerService.info(`Worklist created, innovxcareId=${innovxcareId} — assigned to stableSeries.studyId`);
                } else {
                    loggerService.warn('WorklistClient.create() returned no id. stableSeries.studyId not set.');
                }
            }

            await stableSeriesController.stableSeriesReceiveData(stableSeries);

            res.status(CONSTANT.STATUS_CODE.ACCEPT).json({ message: 'Request accepted for processing' });
        } catch (error) {
            loggerService.error(`Failed to enqueue series id: ${inspect(error)}`);
            res.status(CONSTANT.STATUS_CODE.BAD_REQUEST).json({ error: 'Failed to enqueue request' });
        }
    });
