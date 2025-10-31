/**
 * @file  bundle.route.ts
 * @description The router for the bundle
 * @author Quest-Global
 */

import express, { Request, Response } from 'express';
import { bundleController } from '../../controller/bundle';

const bundleRouter = express.Router();

/**
 * Router for creating bundle.
 */
export default bundleRouter.post('/', async(req: Request, res: Response) => {
    const data = req.body;
    const response = await bundleController.createBundle(data);
    res.status(response.statusCode).json(response.data);
});
