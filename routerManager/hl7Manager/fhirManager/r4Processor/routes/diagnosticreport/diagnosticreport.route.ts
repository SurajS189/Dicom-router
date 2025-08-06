/**
 * @file  diagnosticreport.route.ts
 * @description The router for the diagnostic report
 * @author Quest-Global  
 */

import express from 'express';
import { diagnosticReportController } from '../../controller/diagnosticreport';
const diagnosticReportRouter = express.Router();

diagnosticReportRouter.get('/:id', (req, res) => {
    console.log(`Incoming Request: ${req.method} ${req.url}`);
    const { id } = req.params;
    const response = diagnosticReportController.getDiagnosticReport(id);
    res.status(response.statusCode).json(response.data);
});

export default diagnosticReportRouter;