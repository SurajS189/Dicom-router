/**
 * @file  labmat-order.controller.ts
 * @description Orchestrates Endpoint A: validate the order, enqueue it for async
 *              processing, and return the spec's response envelope. Fast + non-blocking:
 *              the heavy work (backend calls) happens later on the queue worker.
 * @author Quest-Global
 */

import { CONSTANT, loggerService } from '../../utilities';
import { LabmatOrder } from '../../models-manager';
import { validateLabmatOrder } from '../validator/labmat-order.validator';
import LabmatOrderQueue from '../worker/labmat-order-queue';
import { inspect } from 'util';

const { STATUS_CODE, LABMAT } = CONSTANT;

export type ControllerResult = { statusCode: number; body: Record<string, unknown> };

/**
 * Handle a submitted Labmat order.
 * - 400 if validation fails (nothing is queued)
 * - 200 "received" once safely persisted to the queue
 * - 500 on unexpected failure (safe to retry)
 */
export async function createLabmatOrder(order: LabmatOrder): Promise<ControllerResult> {
    try {
        loggerService.info('Labmat Controller: createLabmatOrder called.');

        const validation = validateLabmatOrder(order);
        if (!validation.isValid) {
            loggerService.warn(`Labmat Controller: validation failed: ${validation.error?.message}`);
            return {
                statusCode: STATUS_CODE.BAD_REQUEST,
                body: { status: LABMAT.RESPONSE.ERROR, code: validation.error?.code, message: validation.error?.message },
            };
        }

        // Persist to the durable queue; actual patient/visit/worklist creation happens async.
        await LabmatOrderQueue.enqueue(JSON.stringify(order));

        return {
            statusCode: STATUS_CODE.SUCCESS,
            body: {
                status: LABMAT.RESPONSE.RECEIVED,
                patientId: order.patient.patientId,
                visitId: order.visit.visitId,
                accessionNumbers: order.studies.map((s) => s.accessionNumber),
            },
        };
    } catch (error) {
        loggerService.error(`Labmat Controller: createLabmatOrder error: ${inspect(error)}`);
        return {
            statusCode: STATUS_CODE.INTERNAL_SERVER_ERROR,
            body: { status: LABMAT.RESPONSE.ERROR, code: LABMAT.ERRORS.INTERNAL.code, message: LABMAT.ERRORS.INTERNAL.message },
        };
    }
}
