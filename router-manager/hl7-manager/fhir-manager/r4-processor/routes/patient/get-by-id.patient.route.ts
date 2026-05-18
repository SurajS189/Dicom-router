/**
 * @file  get-by-id.patient.route.ts
 * @description The router for the get patient by id.
 * @author Quest-Global
 */

import express, { Request, Response } from 'express';

const getByIdPatientRouter = express.Router();
/**
 * Router for getting patient details for a given patient Id.
 */
export default getByIdPatientRouter
    .get('/', (req: Request, res: Response) => {
        res.json('Patient getById Route');
    });
