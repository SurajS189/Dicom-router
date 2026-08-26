/**
 * @file  index.ts
 * @description Index file to export all utilities.
 * @author Quest-Global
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
