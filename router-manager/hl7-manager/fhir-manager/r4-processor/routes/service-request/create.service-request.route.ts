/**
 * @file  create.service-request.route.ts
 * @description The router for the create service request
 * @author Quest-Global
 */

import express, { Request, Response } from 'express';
import { createServiceRequestController } from '../../controller/service-request';

const createServiceRequestRouter = express.Router();

/**
 * Router for creating service details.
 */
export default createServiceRequestRouter
    .post('/', async(req: Request, res: Response) => {
        const data = req.body;
        const response = await createServiceRequestController.createServiceRequest(data);
        res.status(response.statusCode).json(response.data);
    });
