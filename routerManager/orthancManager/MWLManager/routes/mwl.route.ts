/**
 * @file  [mwl.route.ts]
 * @description The router for passing json data to controller.
 * @author Quest-Global
 */

import express, { Request, Response } from 'express';
import { convertAndSaveDicomToTxt } from '../controllers/mwl.controller';
import { CONSTANT } from '../../../utilities';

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
        console.log(`Data received in convertWlToDcmRoute:`);
        try {
            const resp = await convertAndSaveDicomToTxt(data,'sample.txt');  // this is for testing only.
            res.status(CONSTANT.STATUS_CODE.ACCEPT).json(resp);
        } catch (error) {
            console.error('Failed to process request:', error);
            res.status(CONSTANT.STATUS_CODE.BAD_REQUEST).json({ error: 'Failed to process request' });
        }
    });
