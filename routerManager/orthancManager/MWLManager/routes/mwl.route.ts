/**
 * @file  [mwl.route.ts]
 * @description The router for passing json data to controller.
 * @author Quest-Global
 */

import express, { Request, Response } from 'express';
import { convertAndSaveDicomToTxt } from '../controllers/mwl.controller';
import { CONSTANT, loggerService } from '../../../utilities';
import { inspect } from 'util';

const convertWlToDcmRoute = express.Router();

/**
 * Testing Purpose Only
 * Route handler for receiving JSON data representing DICOM Worklist information.
 *
 * @route POST /mwl/json
 * @param {Request} req - Express request object containing JSON payload in the body.
 * @param {Response} res - Express response object
 * @returns {Status Code 202} JSON response indicating successful processing.
 * @returns {Status Code 400} Error response if the conversion fails or input is invalid.
 */
export default convertWlToDcmRoute
    .post('/json', async(req: Request, res: Response) => {
        const data: any = req.body;
        loggerService.info(`Data received in convertWlToDcmRoute:`);
        try {
            const resp = await convertAndSaveDicomToTxt(data,'sample.txt');  // this is for testing only.
            res.status(CONSTANT.STATUS_CODE.ACCEPT).json(resp);
        } catch (error) {
            loggerService.error(`Failed to process request: ${inspect(error)}`);
            res.status(CONSTANT.STATUS_CODE.BAD_REQUEST).json({ error: 'Failed to process request' });
        }
    });
