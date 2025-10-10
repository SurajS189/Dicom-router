/**
 * @file  index.ts
 * @description Grouping the routes for all Diagnostic Report related apis.
 * @author Quest-Global
 */

import express from 'express';
import diagnosticReportRouter from './diagnosticreport.route';

const router = express.Router();
export default router
    .use('/', diagnosticReportRouter);
