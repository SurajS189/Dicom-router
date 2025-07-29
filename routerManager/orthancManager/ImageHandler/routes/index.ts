/**
 * @file  [index.ts]
 * @description The index route for orthanc image handler
 * @author Quest-Global  
 */

import express, { Request, Response } from 'express';
import stableSeriesRoute from './stableSeries.route';
const indexRouter = express.Router();

export default indexRouter
    .get('/', (req: Request, res: Response) => {
        console.log("orthanc: get request "+ req.params?.id)
        res.json('Index Route of Orthanc Image Handler');}
    )
        .use('/stableseries', stableSeriesRoute)
