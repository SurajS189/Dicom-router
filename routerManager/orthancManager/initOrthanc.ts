import path from 'path';
import os from 'os';
import { promises as fs } from 'fs';
import { CONSTANT } from '../utilities';

const { readdir, copyFile, chmod, mkdir, stat } = fs;

async function pathExists(p: string): Promise<boolean> {
    try {
        await stat(p);
        return true;
    } catch (e: any) {
        if (e && e.code === 'ENOENT') return false;
        throw e;
    }
}

export async function ensureOrthancAssetsOnDisk(commandPath: string): Promise<void> {
    if (!commandPath) {
        throw new Error('ensureOrthancAssetsOnDisk: commandPath is required');
    }

    const isPackaged = !!(process as any).pkg;
    if (!isPackaged) {
        console.log('Development mode detected; copying Orthanc assets to disk.');
        return;
    }

    const destRoot = path.dirname(commandPath);
    const bundledAssetsDir = path.resolve(__dirname, '../assets/orthanc');

    // Be explicit if assets are missing
    if (!(await pathExists(bundledAssetsDir))) {
        throw new Error(`ensureOrthancAssetsOnDisk: assets dir not found at ${bundledAssetsDir}`);
    }

    await mkdir(destRoot, { recursive: true });

    const fileNames = await readdir(bundledAssetsDir); // expecting only files, no directories
    await Promise.all(
        fileNames.map(async(name) => {
            const srcPath = path.join(bundledAssetsDir, name);
            const destPath = path.join(destRoot, name);
            // Idempotent: skip if already present with non-zero size
            if (await pathExists(destPath)) return;
            await copyFile(srcPath, destPath);
        })
    );
}

/**
 * Ensure the platform-specific `dump2dcm` binary exists on disk and is executable.
 * Works in both dev (node) and packaged (`pkg`) runtimes.
 */
async function ensureExecutableOnDisk(): Promise<string> {
    const isPackaged = !!(process as any).pkg;

    const binName =
        process.platform === CONSTANT.PACKAGE.PLATFORM.MAC ? 'dump2dcm-macos' :
            process.platform === CONSTANT.PACKAGE.PLATFORM.LINUX ? 'dump2dcm-linux' :
                process.platform === CONSTANT.PACKAGE.PLATFORM.WINDOWS ? 'dump2dcm-win.exe' : 'dump2dcm';

    if (isPackaged) {
        // Read from snapshot; write to real FS (tmp)
        const bundledPath = path.resolve(__dirname, '../assets/bin', binName);
        const tempOut = path.join(os.tmpdir(), binName);

        // Only copy if missing
        if (!(await pathExists(tempOut))) {
            await copyFile(bundledPath, tempOut);
            if (process.platform !== CONSTANT.PACKAGE.PLATFORM.WINDOWS && process.platform !== 'win32') {
                await chmod(tempOut, 0o755);
            }
        }
        return tempOut;
    }

    // Dev: use a real FS path inside the repo/app
    // Adjust to your project structure if needed.
    const baseDir = path.resolve(__dirname, '../..');
    const emittedPath = path.join(baseDir, 'assets/bin', binName);
    return emittedPath;
}

let _initPromise: Promise<void> | null = null;
let _dump2dcmPath: string | undefined;

/**
 * Initializes Orthanc-related assets exactly once per process.
 * Safe to call multiple times; all callers await the same promise.
 * Does NOT return anything; use the getters below to access results later.
 */
export function initOrthanc(commandPath: string): Promise<void> {
    if (!commandPath) {
        throw new Error('initOrthanc: commandPath is required');
    }
    if (_initPromise) return _initPromise;

    _initPromise = (async() => {
        await ensureOrthancAssetsOnDisk(commandPath);
        _dump2dcmPath = await ensureExecutableOnDisk();
    })().catch((err) => {
        // allow retries after a failure
        _initPromise = null;
        _dump2dcmPath = undefined;
        throw err;
    });

    return _initPromise;
}


/** Returns the resolved dump2dcm executable path (throws if not initialized). */
export function getDump2dcmPath(): string {
    return _dump2dcmPath!;
}

