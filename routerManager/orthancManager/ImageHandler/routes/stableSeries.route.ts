/**
 * @file  [stableseries.route.ts]
 * @description The router for getting stable series
 * @author Quest-Global  
 */

import express, { Request, Response } from 'express';
import { stableSeriesController } from '../controllers/index';
import { stableSeriesData } from '../types/stableSeries.type';

const getStableseries = express.Router();
export default getStableseries
    .post('/', async (req: Request, res: Response) => {
        const data: stableSeriesData = req.body;
        console.log(`data received:`, data);
        try {
            await stableSeriesController.stableSeriesReceiveData(data);
            res.status(202).json({ message: 'Request accepted for processing' });
        } catch (error) {
            console.error('Failed to enqueue series id:', error);
            res.status(400).json({ error: 'Failed to enqueue request' });
        }
    });