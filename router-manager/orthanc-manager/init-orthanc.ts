import path from 'path';
import os from 'os';
import { promises as fs } from 'fs';
import { CONSTANT, loggerService } from '../utilities';
import { ENVIRONMENT } from '../configuration-manager';
import { updateOrthancJson } from './utils/update-orthanc-json.util';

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

async function copyIfNeeded(src: string, dest: string, replaceFlag?: boolean): Promise<void> {
    try {
        await fs.access(dest);
        if (replaceFlag !== true) {
            loggerService.info(`Skipping existing file: ${dest}`);
            return;
        }
    } catch {
        loggerService.info(`Destination file does not exist, will copy: ${dest}`);
    }
    loggerService.info(`Copying Orthanc asset: ${src} -> ${dest}`);
    await fs.copyFile(src, dest);
}

async function copyAsset(src: string, dest: string, makeExecutable = false, replaceFlag = true): Promise<void> {
    await copyIfNeeded(src, dest, replaceFlag);
    if (makeExecutable && process.platform !== CONSTANT.PACKAGE.PLATFORM.WINDOWS) {
        await chmod(dest, 0o755);
    }
}

function getOrthancAssetNames() {
    if (process.platform === CONSTANT.PACKAGE.PLATFORM.WINDOWS) {
        return {
            assetDir: 'windows',
            runScript: 'run-orthanc.cmd',
            binaryName: 'Orthanc.exe',
            pluginAssets: [
                { src: 'ModalityWorklists.dll', dest: 'Plugins/ModalityWorklists.dll' },
            ],
        };
    }

    // Linux binaries aren't packaged yet since the router currently targets on-prem Windows and macOS for dev purposes. Add Linux assets later if needed.
    // if (process.platform === CONSTANT.PACKAGE.PLATFORM.LINUX) {
    //     return {
    //         assetDir: 'linux',
    //         runScript: 'startOrthanc.command',
    //         binaryName: 'Orthanc',
    //         pluginAssets: [
    //             { src: 'libModalityWorklists.so', dest: 'libModalityWorklists.so' },
    //         ],
    //     };
    // }

    return {
        assetDir: 'macos',
        runScript: 'startOrthanc.command',
        binaryName: 'Orthanc',
        pluginAssets: [
            { src: 'libModalityWorklists.dylib', dest: 'libModalityWorklists.dylib' },
        ],
    };
}

async function copyOrthancBundleFile(
    bundledAssetsDir: string,
    destRoot: string,
    sourceRelativeName: string,
    destRelativeName: string = sourceRelativeName,
    makeExecutable = false,
): Promise<void> {
    const src = path.join(bundledAssetsDir, sourceRelativeName);
    const dest = path.join(destRoot, destRelativeName);
    await mkdir(path.dirname(dest), { recursive: true });
    await copyAsset(src, dest, makeExecutable, ENVIRONMENT.REPLACE_ORTHANC_BINARY_AND_PLUGIN);
}

export async function ensureOrthancAssetsOnDisk(commandPath: string): Promise<void> {
    if (!commandPath) {
        throw new Error('ensureOrthancAssetsOnDisk: commandPath is required');
    }

    const isPackaged = !!(process as any).pkg;
    if (!isPackaged) {
        loggerService.info('Development mode detected. Skipping Orthanc asset extraction.');
        return;
    }

    const { assetDir, runScript, binaryName, pluginAssets } = getOrthancAssetNames();
    const sharedAssetsDir = path.resolve(__dirname, '../assets/orthanc');
    const platformAssetsDir = path.join(sharedAssetsDir, assetDir);
    const destRoot = path.dirname(commandPath);
    const configRealName = 'orthanc.json';

    // Be explicit if assets are missing
    if (!(await pathExists(platformAssetsDir))) {
        throw new Error(`ensureOrthancAssetsOnDisk: assets dir not found at ${platformAssetsDir}`);
    }

    await mkdir(destRoot, { recursive: true });
    // The worklist plugin fails every C-FIND with UnableToProcess when this
    // directory is missing, even if there are simply no scheduled items yet.
    await mkdir(ENVIRONMENT.ORTHANC_WORKLIST_FOLDER_PATH, { recursive: true });

    const jsonsrcPath = path.join(platformAssetsDir, configRealName);
    const jsondestPath = path.join(destRoot, configRealName);
    let jsonSource: string;

    if (ENVIRONMENT.REPLACE_ORTHANC_CONFIG_JSON || !(await pathExists(jsondestPath))) {
        jsonSource = jsonsrcPath;
    } else {
        jsonSource = jsondestPath;
    }

    await copyOrthancBundleFile(platformAssetsDir, destRoot, binaryName, binaryName, true);

    for (const pluginAsset of pluginAssets) {
        await copyOrthancBundleFile(platformAssetsDir, destRoot, pluginAsset.src, pluginAsset.dest);
    }

    await updateOrthancJson(jsonSource, jsondestPath);

    const luaFile = 'orthanc.lua';
    const luasrcPath = path.join(sharedAssetsDir, luaFile);
    const luadestPath = path.join(destRoot, luaFile);
    await copyIfNeeded(luasrcPath, luadestPath, ENVIRONMENT.REPLACE_ORTHANC_LUA_SCRIPT);

    const runsrcPath = path.join(platformAssetsDir, runScript);
    const rundestPath = path.join(destRoot, runScript);
    await copyIfNeeded(runsrcPath, rundestPath, ENVIRONMENT.REPLACE_ORTHANC_RUN_SCRIPT);
}

/**
 * Ensure the platform-specific `dump2dcm` binary exists on disk and is executable.
 * Works in both dev (node) and packaged (`pkg`) runtimes.
 */
async function ensureExecutableOnDisk(): Promise<string> {
    const isPackaged = !!(process as any).pkg;

    const platformDir = getPlatformBinDir();
    const exeName =
        process.platform === CONSTANT.PACKAGE.PLATFORM.WINDOWS
            ? 'dump2dcm.exe'
            : 'dump2dcm';

    if (isPackaged) {
        // Read from snapshot; write to real FS (tmp)
        const bundledDir = path.resolve(__dirname, '../assets/bin', platformDir);
        const tempDir = path.join(os.tmpdir(), `dump2dcm-${platformDir}`);
        const exePath = path.join(tempDir, exeName);

        // Always refresh binaries from packaged assets
        await mkdir(tempDir, { recursive: true });

        const files = await fs.readdir(bundledDir);
        for (const file of files) {
            await copyFile(path.join(bundledDir, file), path.join(tempDir, file));
        }

        if (process.platform !== CONSTANT.PACKAGE.PLATFORM.WINDOWS) {
            await chmod(exePath, 0o755);
        }
        return exePath;
    }

    // Dev: use a real FS path inside the repo/app
    // Adjust to your project structure if needed.
    return path.resolve(__dirname, '../../assets/bin', platformDir, exeName);
}

async function ensureStorescuExecutableOnDisk(): Promise<string> {
    const isPackaged = !!(process as any).pkg;

    const platformDir = getPlatformBinDir();
    const exeName =
        process.platform === CONSTANT.PACKAGE.PLATFORM.WINDOWS
            ? 'storescu.exe'
            : 'storescu';

    if (isPackaged) {
        // Read from snapshot; write to real FS (tmp)
        const bundledDir = path.resolve(__dirname, '../assets/bin', platformDir);
        const tempDir = path.join(os.tmpdir(), `storescu-${platformDir}`);
        const exePath = path.join(tempDir, exeName);

        // Always refresh binaries from packaged assets
        await mkdir(tempDir, { recursive: true });
        const files = await fs.readdir(bundledDir);
        for (const file of files) {
            await copyFile(path.join(bundledDir, file), path.join(tempDir, file));
        }

        if (process.platform !== CONSTANT.PACKAGE.PLATFORM.WINDOWS) {
            await chmod(exePath, 0o755);
        }
        return exePath;
    }

    return path.resolve(__dirname, '../../assets/bin', platformDir, exeName);
}

async function ensureDcmencapExecutableOnDisk(): Promise<string> {
    const isPackaged = !!(process as any).pkg;

    const platformDir = getPlatformBinDir();
    const exeName =
        process.platform === CONSTANT.PACKAGE.PLATFORM.WINDOWS
            ? 'dcmencap.exe'
            : 'dcmencap';

    if (isPackaged) {
        const bundledDir = path.resolve(__dirname, '../assets/bin', platformDir);
        const tempDir = path.join(os.tmpdir(), `dcmencap-${platformDir}`);
        const exePath = path.join(tempDir, exeName);

        // Always refresh binaries from packaged assets
        await mkdir(tempDir, { recursive: true });

        const files = await fs.readdir(bundledDir);
        for (const file of files) {
            await copyFile(path.join(bundledDir, file), path.join(tempDir, file));
        }
        if (process.platform !== CONSTANT.PACKAGE.PLATFORM.WINDOWS) {
            await chmod(exePath, 0o755);
        }
        return exePath;
    }

    return path.resolve(__dirname, '../../assets/bin', platformDir, exeName);
}


async function ensureDicomDictionaryOnDisk(): Promise<string> {
    const isPackaged = !!(process as any).pkg;
    const dictName = 'dicom.dic';

    if (isPackaged) {
        const bundledPath = path.resolve(__dirname, '../assets/dicom', dictName);
        const tempOut = path.join(os.tmpdir(), dictName);

        await copyFile(bundledPath, tempOut);
        return tempOut;
    }

    const baseDir = path.resolve(__dirname, '../../assets/dicom');
    return path.join(baseDir, dictName);
}

let _initPromise: Promise<void> | null = null;
let _dump2dcmPath: string | undefined;
let _storescuPath: string | undefined;
let _dicomDictPath: string | undefined;
let _dcmencapPath: string | undefined;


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
        _dcmencapPath = await ensureDcmencapExecutableOnDisk();
        _storescuPath = await ensureStorescuExecutableOnDisk();
        _dicomDictPath = await ensureDicomDictionaryOnDisk();
    })().catch((err) => {
        // allow retries after a failure
        _initPromise = null;
        _dump2dcmPath = undefined;
        _dcmencapPath = undefined;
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

/** Returns the platform-specific binary directory name for dump2dcm. */
function getPlatformBinDir(): string {
    if (process.platform === CONSTANT.PACKAGE.PLATFORM.WINDOWS) return 'windows';
    if (process.platform === CONSTANT.PACKAGE.PLATFORM.MAC) return 'macos';
    if (process.platform === CONSTANT.PACKAGE.PLATFORM.LINUX) return 'linux';
    return '';
}

export function getStorescuPath(): string {
    return _storescuPath!;
}

export function getDicomDictPath(): string {
    return _dicomDictPath!;
}

export function getDcmencapPath(): string {
    return _dcmencapPath!;
}
