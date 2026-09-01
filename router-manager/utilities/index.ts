/**
 * @file  index.ts
 * @description Index file to export all utilities.
 * @author Quest-Global
 */

/**
 * NOTE — module-load cycle. This barrel participates in a pre-existing circular
 * dependency:
 *
 *   utilities (this file) -> axios-instance -> auth-interceptor -> api-manager
 *   -> orthanc-client -> utilities
 *
 * orthanc-client reads CONSTANT at module load, so if this barrel is the first
 * thing an entry point imports, CONSTANT is still undefined when the cycle comes
 * back around and the process crashes at startup. index.ts is safe only because
 * of the order its imports happen to resolve in.
 *
 * Any NEW entry point (a script, a worker, a harness) must therefore `import
 * '../../api-manager'` BEFORE importing anything from this barrel, which forces
 * this module to finish initializing first.
 */

import axiosInstance from './axios-instance';
import { calculateAgeFromDOB } from './calculate-age';
import CONSTANT from './constant';
import loggerService from './logger';
import { formatGenderForAPI, normalizeGender } from './normalize-gender';
import { studyUidFromKey } from './deterministic-uid.util';
import { parseDate } from './parse-date';
import { withRetry } from './retry-util';
import safeStringify from './safe-stringify';
import { convertKeysToCamelCase } from './to-camel-case';
import { convertKeysToSnakeCase } from './to-snake-case';


export {
    CONSTANT,
    axiosInstance,
    withRetry,
    convertKeysToCamelCase,
    convertKeysToSnakeCase,
    normalizeGender,
    formatGenderForAPI,
    studyUidFromKey,
    calculateAgeFromDOB,
    loggerService,
    safeStringify,
    parseDate,
};
