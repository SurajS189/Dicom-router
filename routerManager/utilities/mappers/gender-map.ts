/**
 * @file  gender-map.ts
 * @description converts arrays, objects, etc to camel case.
 * @author Quest-Global
 */

export const GENDER_INPUT_MAP = {
    male: 'M',
    m: 'M',

    female: 'F',
    f: 'F',

    other: 'O',
    o: 'O',
};

export const GENDER_OUTPUT_MAP = {
    M: 'male',
    F: 'female',
    O: 'other',
};
