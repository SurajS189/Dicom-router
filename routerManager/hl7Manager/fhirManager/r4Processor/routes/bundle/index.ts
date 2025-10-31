/**
 * @file  index.ts
 * @description Grouping the routes for all bundle related apis.
 * @author Quest-Global
 */

import express from 'express';
import bundleRouter from './bundle.route';

const router = express.Router();
export default router
    .post('/', bundleRouter);
