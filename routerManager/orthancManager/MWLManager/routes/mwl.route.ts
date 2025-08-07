/**
 * @file  [mwl.route.ts]
 * @description The router for passing json data to controller.
 * @author Quest-Global  
 */

import express, { Request, Response } from 'express';
import { convertAndSaveDicomToTxt } from '../controllers/mwl.controller';

const convertWlToDcmRoute = express.Router();
export default convertWlToDcmRoute
    .post('/json', async (req: Request, res: Response) => {
        const data: any = req.body;
        console.log(`data received:`, data);
        try {
            const resp = await convertAndSaveDicomToTxt(data,"sample.txt");
            res.status(202).json(resp);
        } catch (error) {
            console.error('Failed to process request:', error);
            res.status(400).json({ error: 'Failed to process request' });
        }
    });