/**
 * @file  to-camel-case.ts
 * @description converts arrays, objects, etc to camel case.
 * @author Quest-Global
 */

// Helper: Convert snake_case to camelCase
function toCamelCase(str: string): string {
    return str.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase());
}

// Main: Convert all keys in an object (or array of objects) to camelCase
export function convertKeysToCamelCase<T>(input: T): T {
    if (Array.isArray(input)) {
        return input.map(convertKeysToCamelCase) as unknown as T;
    } else if (input instanceof Date) {
        return input;
    } else if (input !== null && typeof input === 'object') {
        const result: any = {};
        for (const [key, value] of Object.entries(input)) {
            const camelKey = toCamelCase(key);
            result[camelKey] = convertKeysToCamelCase(value);
        }
        return result;
    }
    return input;
}
