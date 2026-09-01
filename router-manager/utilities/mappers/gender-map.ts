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

/**
 * Stored code -> what the SPARK backend accepts on the wire.
 *
 * The backend validates `patient.gender` against CONSTANT.VALIDATOR.GENDER_VALUES,
 * which is now ['M','F','O'] (it previously accepted 'male'/'female'/'other'). The
 * router already stores M/F/O, so this is a pass-through today — but keep the map
 * rather than deleting the call, so a future contract change is a one-line edit here
 * instead of a hunt through every service.
 */
export const GENDER_OUTPUT_MAP = {
    M: 'M',
    F: 'F',
    O: 'O',
};
