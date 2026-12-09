// scripts/stage-pkg.mjs <macos-arm64|macos-x64|win-x64>
//
// Stages build/pkg/<target>/ with the bundle and only the assets that target needs,
// then writes a pkg config for it. The runtime finds assets relative to the bundle
// (dist-bundle/../assets), so the staged layout mirrors the repo layout.
// macOS Mach-O files are thinned to the target arch, so universal binaries in the repo
// work for both arm64 and x64. A binary that lacks the target arch fails the build.
import { cp, mkdir, rm, readdir, writeFile, stat } from 'fs/promises';
import { execFileSync } from 'child_process';
import { join, resolve } from 'path';

const TARGETS = {
    'macos-arm64': { platform: 'macos', arch: 'arm64' },
    'macos-x64': { platform: 'macos', arch: 'x86_64' },
    'win-x64': { platform: 'windows' },
};

const target = process.argv[2];
const spec = TARGETS[target];
if (!spec) {
    console.error(`[stage-pkg] Unknown target "${target}". Use one of: ${Object.keys(TARGETS).join(', ')}`);
    process.exit(1);
}

const root = process.cwd();
const stage = resolve(root, 'build/pkg', target);
const assetDirs = [
    `assets/bin/${spec.platform}`,
    `assets/orthanc/${spec.platform}`,
    'assets/orthanc/orthanc.lua',
    'assets/dicom',
    'assets/migration-helpers.js',
    'assets/migrations',
];

async function* walk(dir) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
        const p = join(dir, entry.name);
        if (entry.isDirectory()) yield* walk(p);
        else yield p;
    }
}

function machoArchs(file) {
    try {
        return execFileSync('lipo', ['-archs', file], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim().split(/\s+/);
    } catch {
        return null; // not a Mach-O file (json, scripts, ...)
    }
}

async function thinMacho(dir, arch) {
    for await (const file of walk(dir)) {
        const archs = machoArchs(file);
        if (!archs) continue;
        const name = file.slice(stage.length + 1);
        if (!archs.includes(arch)) {
            throw new Error(`${name} contains [${archs.join(', ')}] but not ${arch}. Add an ${arch} or universal build of it.`);
        }
        if (archs.length > 1) {
            execFileSync('lipo', ['-thin', arch, file, '-output', `${file}.thin`]);
            await rm(file);
            await cp(`${file}.thin`, file);
            await rm(`${file}.thin`);
            console.log(`[stage-pkg] Thinned ${name} to ${arch}`);
        }
    }
}

async function main() {
    await rm(stage, { recursive: true, force: true });
    await mkdir(join(stage, 'dist-bundle'), { recursive: true });
    await cp(join(root, 'dist-bundle/index.js'), join(stage, 'dist-bundle/index.js'));
    for (const rel of assetDirs) {
        await stat(join(root, rel)); // fail clearly if an expected asset is missing
        await cp(join(root, rel), join(stage, rel), { recursive: true, preserveTimestamps: true });
    }
    if (spec.arch) {
        await thinMacho(join(stage, 'assets'), spec.arch);
    }
    // node_modules stays at the repo root; Node and pkg resolve it by walking up from the bundle.
    const config = {
        assets: ['assets/**/*', join(root, 'node_modules/sqlite3/build/Release/*.node')],
    };
    await writeFile(join(stage, 'pkg.json'), JSON.stringify(config, null, 2));
    console.log(`[stage-pkg] Staged ${target} in ${stage}`);
}

main().catch(err => {
    console.error(`[stage-pkg] ${err.message}`);
    process.exit(1);
});
