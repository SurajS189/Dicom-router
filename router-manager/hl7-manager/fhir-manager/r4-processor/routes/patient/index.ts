/**
 * @file  index.ts
 * @description Grouping the routes for all Patient related apis.
 * @author Quest-Global
 */

import express from 'express';
import createPatientRouter from './create.patient.route';
import getByIdPatientRouter from './get-by-id.patient.route';

const router = express.Router();
export default router
    .get('/:id', getByIdPatientRouter)
    .post('/', createPatientRouter);
