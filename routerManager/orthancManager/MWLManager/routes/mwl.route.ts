/**
 * @file  [mwl.route.ts]
 * @description The router for passing json data to controller.
 * @author Quest-Global  
 */

import express, { Request, Response } from 'express';
import { convertAndSaveDicomToTxt } from '../controllers/mwl.controller';
import { fileURLToPath } from "url";
import { loggerService } from '../../../utilities';
const __filename = fileURLToPath(import.meta.url);
const logger = loggerService.createLogger(__filename);

const convertWlToDcmRoute = express.Router();

/**
 * Testing Purpose Only
 * Route handler for receiving JSON data representing DICOM Worklist information.
 *
 * @route POST /mwl/json
 * @param {Request} req - Express request object containing JSON payload in the body.
 * @param {Response} res - Express response object
 * @returns {202} JSON response indicating successful processing.
 * @returns {400} Error response if the conversion fails or input is invalid.
 */
export default convertWlToDcmRoute
    .post('/json', async (req: Request, res: Response) => {
        const data: any = req.body;
        logger.info(`data received:`, data);
        try {
            const resp = await convertAndSaveDicomToTxt(data,"sample.txt");  // this is for testing only.
            res.status(202).json(resp);
        } catch (error) {
            logger.error('Failed to process request:', error);
            res.status(400).json({ error: 'Failed to process request' });
        }
    });