/**
 * @file  diagnostic-report.route.ts
 * @description The router for the diagnostic report
 * @author Quest-Global
 */

import express from 'express';
import { diagnosticReportController } from '../../controller/diagnostic-report';

const diagnosticReportRouter = express.Router();
/**
 * Router for getting diagnostic report.
 */
diagnosticReportRouter.get('/:id', (req, res) => {
    const { id } = req.params;
    const response = diagnosticReportController.getDiagnosticReport(id);
    res.status(response.statusCode).json(response.data);
});

export default diagnosticReportRouter;
