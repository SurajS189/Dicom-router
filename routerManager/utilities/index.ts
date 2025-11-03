/**
 * @file  index.ts
 * @description Index file to export all utilities.
 * @author Quest-Global
 */

import axiosInstance from './axios-instance';
import { calculateAgeFromDOB } from './calculate-age';
import CONSTANT from './constant';
import { GenericQueue } from './generic-queue';
import Logger from './logger';
import loggerService from './logger-service';
import { formatGenderForAPI, normalizeGender } from './normalize-gender';
import { withRetry } from './retry-util';
import { convertKeysToCamelCase } from './to-camel-case';
import { convertKeysToSnakeCase } from './to-snake-case';


export {
    CONSTANT,
    axiosInstance,
    withRetry,
    GenericQueue,
    convertKeysToCamelCase,
    convertKeysToSnakeCase,
    normalizeGender,
    formatGenderForAPI,
    calculateAgeFromDOB,
    Logger,
    loggerService,
};
