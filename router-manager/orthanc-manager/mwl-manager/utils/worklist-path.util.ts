/**
 * @file  worklist-path.util.ts
 * @description Guards for backend worklist ids before they become file names in the Worklists folder.
 */

import path from 'path';

// Starts with a letter/digit so it can never be `.` or `..`; no separators or NUL.
const SAFE_WORKLIST_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

/** Throws unless the id is safe to use as a file-name stem. */
export function assertSafeWorklistId(id: string): void {
    if (typeof id !== 'string' || !SAFE_WORKLIST_ID.test(id) || id.includes('..')) {
        throw new Error(`Refusing unsafe worklist id: ${JSON.stringify(id)}`);
    }
}

/** Resolves `fileName` inside `folder` and throws if it would land anywhere else. */
export function resolveInsideFolder(folder: string, fileName: string): string {
    const root = path.resolve(folder);
    const fullPath = path.resolve(root, fileName);
    if (path.dirname(fullPath) !== root) {
        throw new Error(`Refusing path outside worklist folder: ${JSON.stringify(fileName)}`);
    }
    return fullPath;
}
