/**
 * @file  diagnosticreport.route.ts
 * @description The router for the diagnostic report
 * @author Quest-Global  
 */

import express from 'express';
import { diagnosticReportController } from '../../controller/diagnosticreport';
import { fileURLToPath } from 'url';
import { loggerService } from '../../../../../utilities';
const __filename = fileURLToPath(import.meta.url);
const logger = loggerService.createLogger(__filename);

const diagnosticReportRouter = express.Router();
/**
 * Router for getting diagnostic report.
 */
diagnosticReportRouter.get('/:id', (req, res) => {
    logger.info(`Incoming Request: ${req.method} ${req.url}`);
    const { id } = req.params;
    const response = diagnosticReportController.getDiagnosticReport(id);
    res.status(response.statusCode).json(response.data);
});

export default diagnosticReportRouter;