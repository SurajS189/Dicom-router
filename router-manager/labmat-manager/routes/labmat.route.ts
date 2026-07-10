/**
 * @file  labmat.route.ts
 * @description Route for Endpoint A — Submit Order.
 * 
 */

import express, { Request, Response } from 'express';
import { CONSTANT } from '../../utilities';
import { createLabmatOrder } from '../controller/labmat-order.controller';

const labmatRouter = express.Router();

/** POST /orders — submit a patient + visit + studies order. */
export default labmatRouter.post(CONSTANT.LABMAT.ORDERS_PATH, async(req: Request, res: Response) => {
    const result = await createLabmatOrder(req.body);
    res.status(result.statusCode).json(result.body);
});
