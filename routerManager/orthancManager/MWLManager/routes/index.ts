/**
 * @file  [index.ts]
 * @description The index route for orthanc mwl manager.
 * @author Quest-Global  
 */

import express, { Request, Response } from 'express';
import convertWlToDcmRoute from './mwl.route'
const indexRouter = express.Router();

export default indexRouter
    .get('/', (req: Request, res: Response) => {
        console.log("mwl: get request "+ req.params?.id)
        res.json('Index Route of Orthanc MWL Manager');}
    )
        .use('/mwl', convertWlToDcmRoute)
