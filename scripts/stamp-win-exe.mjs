// scripts/stamp-win-exe.mjs <path-to-exe> [product-name] [internal-name]
//
// R-08 (R1-5816): sets the Windows version resource on a packaged exe. Signing is separate,
// handled by smctl in infra-jenkins-shared-lib's packageRouterInstallers.groovy.
//
// rcedit needs Wine (no Windows build host here). PROJECT_SHOULD_SIGN=Y, Jenkins' existing
// release-build flag, makes a stamping failure fail the build instead of skipping silently.
import { readFile } from 'fs/promises';
import { rcedit } from 'rcedit';

const exePath = process.argv[2];
const productName = process.argv[3] || 'Spark DICOM Router';
const internalName = process.argv[4] || 'ixc-router';
if (!exePath) {
    console.error('[stamp-win-exe] Usage: node scripts/stamp-win-exe.mjs <path-to-exe> [product-name] [internal-name]');
    process.exit(1);
}

const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
const fileVersion = `${pkg.version}.0`; // Windows version resources need four parts

try {
    await rcedit(exePath, {
        'version-string': {
            ProductName: productName,
            FileDescription: productName,
            CompanyName: 'InnovXcare',
            InternalName: internalName,
            OriginalFilename: `${internalName}.exe`,
        },
        'file-version': fileVersion,
        'product-version': fileVersion,
    });
    console.log(`[stamp-win-exe] Version resource set to ${fileVersion} on ${exePath}`);
} catch (err) {
    if (process.env.PROJECT_SHOULD_SIGN === 'Y') {
        console.error(`[stamp-win-exe] Failed to stamp ${exePath} on a release build (PROJECT_SHOULD_SIGN=Y): ${err.message}`);
        process.exit(1);
    }
    console.warn(`[stamp-win-exe] Skipped stamping ${exePath}: ${err.message}`);
}
