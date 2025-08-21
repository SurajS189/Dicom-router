/**
 * @file  create.patient.route.ts
 * @description The router for the create patient
 * @author Quest-Global  
 */

import express, { Request, Response } from 'express';
import { createPatientController } from '../../controller/patient/index';

const createPatientRouter = express.Router();
/**
 * Router for creating patient.
 */
export default createPatientRouter
    .post('/', async (req: Request, res: Response) => {
        const data = req.body;
        const response = await createPatientController.createPatient(data);
        res.status(response.statusCode).json(response.data);
    });