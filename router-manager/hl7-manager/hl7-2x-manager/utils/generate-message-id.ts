/**
 * @file generate-message-id.ts
 * @description To generate a message Id.
 * @author Quest-Global
 */

import { CONSTANT } from '../../../utilities';

/**
 * This function generates a random message Id.
 *
 * @returns - Returns a random message Id.
 */
export function generateMessageId(): string {
    const timestampPart: string = Date.now().toString();
    const randomPart: string = Math.floor(Math.random() * CONSTANT.HL7.ID_CONFIG.RANDOM_MAX).toString().padStart(CONSTANT.HL7.ID_CONFIG.RANDOM_PAD_LENGTH, CONSTANT.PADDING_CHAR);
    return `${timestampPart}${randomPart}`.substring(0, CONSTANT.HL7.ID_CONFIG.LENGTH);
}
