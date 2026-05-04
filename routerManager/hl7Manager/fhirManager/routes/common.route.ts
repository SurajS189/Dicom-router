/**
 * @file  common.route.ts
 * @description The common route file for FHIR versions with resourceTypes.
 * @author Quest-Global
 */

import express from 'express';
import patientR4Router from '../r4-processor/routes/patient/index';
import diagnosticReportRouter from '../r4-processor/routes/diagnostic-report/index';
import visitRouter from '../r4-processor/routes/visit/index';
import serviceRequestRouter from '../r4-processor/routes/service-request/index';
import bundleRouter from '../r4-processor/routes/bundle/index';
import { CONSTANT } from '../../../utilities';
const commonRouter = express.Router();

/**
 * Handles route.
 */
export default commonRouter
    .use('/r4/Patient', patientR4Router)
    .use('/r4/DiagnosticReport', diagnosticReportRouter)
    .use('/r4/Encounter', visitRouter)
    .use('/r4/ServiceRequest', serviceRequestRouter)
    .use('/r4/Bundle', bundleRouter)
    .use('/', (req, res) => res.sendStatus(CONSTANT.STATUS_CODE.NOT_FOUND));
