/**
 * @file  [getById.patient.route.ts]
 * @description The router for the get patient by id.
 * @author Quest-Global  
 */

import express, { Request, Response } from 'express';

const getByIdPatientRouter = express.Router();
export default getByIdPatientRouter
    .get('/', (req: Request, res: Response) => {
        res.json('Patient getById Route')
    });