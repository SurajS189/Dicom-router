import path from 'path';
import os from 'os';
import { promises as fs } from 'fs';
import { CONSTANT, loggerService } from '../utilities';

const { copyFile, chmod, mkdir, stat } = fs;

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
        loggerService.info('Development mode detected; copying Orthanc assets to disk.');
        return;
    }

    const destRoot = path.dirname(commandPath);
    const bundledAssetsDir = path.resolve(__dirname, '../assets/orthanc');

    // Be explicit if assets are missing
    if (!(await pathExists(bundledAssetsDir))) {
        throw new Error(`ensureOrthancAssetsOnDisk: assets dir not found at ${bundledAssetsDir}`);
    }

    await mkdir(destRoot, { recursive: true });

    let configName: string;
    let runScript: string;
    if (process.platform === CONSTANT.PACKAGE.PLATFORM.WINDOWS){
        configName = 'orthancWin.json';
        runScript = 'run-orthanc.cmd';
    }
    else{
        configName = 'orthancMac.json';
        runScript = 'startOrthanc.command';
    }
    const configRealName = 'orthanc.json';
    const jsonsrcPath = path.join(bundledAssetsDir, configName);
    const jsondestPath = path.join(destRoot, configRealName);
    if (!(await pathExists(jsondestPath)))
        await copyFile(jsonsrcPath, jsondestPath);

    const luaFile = 'orthanc.lua';
    const luasrcPath = path.join(bundledAssetsDir, luaFile);
    const luadestPath = path.join(destRoot, luaFile);
    if (!(await pathExists(luadestPath)))
        await copyFile(luasrcPath, luadestPath);

    const runsrcPath = path.join(bundledAssetsDir, runScript);
    const rundestPath = path.join(destRoot, runScript);
    if (!(await pathExists(rundestPath)))
        await copyFile(runsrcPath, rundestPath);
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
            if (process.platform !== CONSTANT.PACKAGE.PLATFORM.WINDOWS) {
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

async function ensureStorescuExecutableOnDisk(): Promise<string> {
    const isPackaged = !!(process as any).pkg;

    const binName =
        process.platform === CONSTANT.PACKAGE.PLATFORM.MAC ? 'storescu-macos' :
            process.platform === CONSTANT.PACKAGE.PLATFORM.LINUX ? 'storescu-linux' :
                process.platform === CONSTANT.PACKAGE.PLATFORM.WINDOWS ? 'storescu-win.exe' :
                    'storescu';

    if (isPackaged) {
        const bundledPath = path.resolve(__dirname, '../assets/bin', binName);
        const tempOut = path.join(os.tmpdir(), binName);

        if (!(await pathExists(tempOut))) {
            await copyFile(bundledPath, tempOut);
            if (process.platform !== CONSTANT.PACKAGE.PLATFORM.WINDOWS) {
                await chmod(tempOut, 0o755);
            }
        }
        return tempOut;
    }

    const baseDir = path.resolve(__dirname, '../..');
    return path.join(baseDir, 'assets/bin', binName);
}

async function ensureDicomDictionaryOnDisk(): Promise<string> {
    const isPackaged = !!(process as any).pkg;
    const dictName = 'dicom.dic';

    if (isPackaged) {
        const bundledPath = path.resolve(__dirname, '../assets/dicom', dictName);
        const tempOut = path.join(os.tmpdir(), dictName);

        if (!(await pathExists(tempOut))) {
            await copyFile(bundledPath, tempOut);
        }
        return tempOut;
    }

    const baseDir = path.resolve(__dirname, '../..');
    return path.join(baseDir, 'assets/dicom', dictName);
}



let _initPromise: Promise<void> | null = null;
let _dump2dcmPath: string | undefined;
let _storescuPath: string | undefined;
let _dicomDictPath: string | undefined;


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
        _storescuPath = await ensureStorescuExecutableOnDisk();
        _dicomDictPath = await ensureDicomDictionaryOnDisk();
    })().catch((err) => {
        // allow retries after a failure
        _initPromise = null;
        _dump2dcmPath = undefined;
        _storescuPath = undefined;
        _dicomDictPath = undefined;
        throw err;
    });

    return _initPromise;
}


/** Returns the resolved dump2dcm executable path (throws if not initialized). */
export function getDump2dcmPath(): string {
    return _dump2dcmPath!;
}

export function getStorescuPath(): string {
    return _storescuPath!;
}

export function getDicomDictPath(): string {
    return _dicomDictPath!;
}
