/**
 * @file  [create.patient.route.ts]
 * @description The router for the create patient
 * @author Quest-Global  
 */

import express, { Request, Response } from 'express';
import { createPatientController } from '../../controller/patient/index';

const createPatientRouter = express.Router();
export default createPatientRouter
    .post('/', (req: Request, res: Response) => {
        const data = req.body;
        const response = createPatientController.createPatient(data);
        res.status(response.statusCode).json(response.data);
    });