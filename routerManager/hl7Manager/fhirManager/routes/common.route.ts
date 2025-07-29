/**
 * @file  [common.route.ts]
 * @description The common route file for FHIR versions with resourceTypes.
 * @author Quest-Global  
 */

import express, { Request, Response } from 'express';
const commonRouter = express.Router();

import patientR4Router from '../r4Processor/routes/patient/index';

export default commonRouter
    .get('/', (req: Request, res: Response) => {res.json('Common Route');})
    .use('/r4/patient', patientR4Router);