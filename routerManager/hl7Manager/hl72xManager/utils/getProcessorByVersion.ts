/**
 * @file getProcessorByVersion.ts
 * @description Returns the processor instance for a given HL7 version string.
 */

import { fileURLToPath } from "url";
import { CONSTANT, loggerService } from "../../../utilities";
import BaseHL7Processor from "../processor/base_processor";
import { V2_6_Processor } from "../processor/v2_6/v2_6_processor";
const __filename = fileURLToPath(import.meta.url);
const logger = loggerService.createLogger(__filename);

/**
 * To get the processor instance for a given HL7 version.
 *
 * @param {string} version - HL7 version
 * @returns - Returns the processor instance for a given HL7 version string.
 */
export function getProcessorByVersion(version: string): BaseHL7Processor {
    switch (version) {
        case CONSTANT.HL7.V2_6.VERSION:
            return new V2_6_Processor();
        default:
            logger.error(`No processor found for HL7 version: ${version}`);
            throw new Error(`Unsupported HL7 version: ${version}`);
    }
}