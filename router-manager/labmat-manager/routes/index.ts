/**
 * @file  index.ts
 * @description Groups Labmat routes behind the API-key auth middleware.
 * 
 */

import express from 'express';
import { labmatApiKeyAuth } from '../middleware/api-key.middleware';
import labmatRouter from './labmat.route';

const router = express.Router();

// Every Labmat route requires a valid API key first.
export default router.use(labmatApiKeyAuth).use('/', labmatRouter);
