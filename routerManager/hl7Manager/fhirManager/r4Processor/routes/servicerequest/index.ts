/**
 * @file  index.ts
 * @description Grouping the routes for all service request related apis.
 * @author Quest-Global
 */

import express from 'express';
import createServiceRequestRouter from './create.servicerequest.route';

const router = express.Router();
export default router
    .post('/', createServiceRequestRouter);
