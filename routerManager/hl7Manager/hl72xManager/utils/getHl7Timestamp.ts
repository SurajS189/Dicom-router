/**
 * @file getHl7Timestamp.ts
 * @description To generate HL7 timestamp.
 * @author Quest-Global
 */

import { CONSTANT } from '../../../utilities';

/**
 * To generate HL7 timestamp.
 *
 * @returns - Returns HL7 timestamp.
 */
export function getHl7Timestamp(): string {
    const now = new Date();
    return (
        now.getFullYear().toString() +
    (now.getMonth() + 1).toString().padStart(CONSTANT.TIMESTAMP_PAD_LENGTH, CONSTANT.PADDING_CHAR) +
    now.getDate().toString().padStart(CONSTANT.TIMESTAMP_PAD_LENGTH, CONSTANT.PADDING_CHAR) +
    now.getHours().toString().padStart(CONSTANT.TIMESTAMP_PAD_LENGTH, CONSTANT.PADDING_CHAR) +
    now.getMinutes().toString().padStart(CONSTANT.TIMESTAMP_PAD_LENGTH, CONSTANT.PADDING_CHAR) +
    now.getSeconds().toString().padStart(CONSTANT.TIMESTAMP_PAD_LENGTH, CONSTANT.PADDING_CHAR)
    );
}
