/**
 * @file  index.ts
 * @description Grouping the routes for all visit related apis.
 * @author Quest-Global  
 */

import express from 'express'
import createVisitRouter from './create.visit.route';

const router = express.Router();
export default router
    .post('/', createVisitRouter);