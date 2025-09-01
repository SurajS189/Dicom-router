/**
 * @file  common.route.ts
 * @description The common route file for FHIR versions with resourceTypes.
 * @author Quest-Global  
 */

import express, { Request, Response } from 'express';
import patientR4Router from '../r4Processor/routes/patient/index';
import diagnosticReportRouter from '../r4Processor/routes/diagnosticreport/index';
import visitRouter from '../r4Processor/routes/visit/index';
import serviceRequestRouter from '../r4Processor/routes/serviceRequest/index';
const commonRouter = express.Router();

/**
 * Handles route.
 */
export default commonRouter
    .get('/', (req: Request, res: Response) => {res.json('Common Route');})
    .use('/r4/Patient', patientR4Router)
    .use('/r4/DiagnosticReport', diagnosticReportRouter)
    .use('/r4/Encounter', visitRouter)
    .use('/r4/ServiceRequest', serviceRequestRouter);