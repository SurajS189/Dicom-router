/**
 * @file  to-snake-case.ts
 * @description converts arrays, objects, etc to snake case.
 * @author Quest-Global
 */

// Helper: Convert camelCase to snake_case
function camelToSnake(str: string): string {
    return str
        .replace(/([a-z0-9])([A-Z])/g, '$1_$2') // insert _ between lower+upper
        .replace(/([A-Z])([A-Z][a-z])/g, '$1_$2') // insert _ between all-caps and capitalized word
        .toLowerCase();
}

// Main: Recursively convert all object keys from camelCase to snake_case
export function convertKeysToSnakeCase<T>(input: T): T {
    if (Array.isArray(input)) {
        return input.map(convertKeysToSnakeCase) as unknown as T;
    }

    if (input instanceof Date) {
        return input;
    }

    if (input !== null && typeof input === 'object') {
        const result: Record<string, unknown> = {};
        for (const [key, value] of Object.entries(input)) {
            const newKey = typeof key === 'string' ? camelToSnake(key) : key;
            result[newKey] = convertKeysToSnakeCase(value);
        }
        return result as T;
    }

    return input;
}
