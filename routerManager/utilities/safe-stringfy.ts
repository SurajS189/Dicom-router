/**
 * @file  safe-stringfy.ts
 * @description Safely converts a JavaScript object into a JSON string
 * @author Quest-Global
 */

/**
 * Safely converts a JavaScript object into a JSON string by handling circular
 * references that would normally cause `JSON.stringify()` to throw an error.
 *
 * @param obj - The object to stringify. May contain nested structures or circular references.
 *
 * @returns A JSON-formatted string representation of the input object. Circular
 *          references are replaced with the string `"__CIRCULAR__"`.
 */
export default function safeStringify(obj: any): string {
    const seen = new WeakSet();

    return JSON.stringify(obj, function (key, value) {
        if (typeof value === "object" && value !== null) {
            if (seen.has(value)) {
                // Circular reference found, replace with placeholder
                return "__CIRCULAR__";
            }
            seen.add(value);
        }
        return value;
    });
}
