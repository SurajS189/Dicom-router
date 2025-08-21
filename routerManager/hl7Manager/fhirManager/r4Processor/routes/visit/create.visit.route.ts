/**
 * @file  create.visit.route.ts
 * @description The router for the create visit
 * @author Quest-Global  
 */

import express, { Request, Response } from 'express';
import { createVisitController } from '../../controller/visit';

const createVisitRouter = express.Router();
/**
 * Router for creating patient visit details.
 */
export default createVisitRouter
    .post('/', async (req: Request, res: Response) => {
        const data = req.body;
        const response = await createVisitController.createVisit(data);
        res.status(response.statusCode).json(response.data);
    });