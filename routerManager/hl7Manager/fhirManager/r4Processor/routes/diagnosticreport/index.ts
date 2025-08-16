/**
 * @file  index.ts
 * @description Grouping the routes for all Diagnostic Report related apis.
 * @author Quest-Global  
 */

import express from 'express'
import diagnosticReportRouter from './diagnosticreport.route';
import { fileURLToPath } from 'url';
import { loggerService } from '../../../../../utilities';
const __filename = fileURLToPath(import.meta.url);
const logger = loggerService.createLogger(__filename);

const router = express.Router();
export default router
    .use('/', diagnosticReportRouter);