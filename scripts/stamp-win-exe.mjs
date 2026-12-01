// scripts/stamp-win-exe.mjs <path-to-exe>
//
// R-08 (R1-5816): sets the Windows version resource from package.json, then signs and verifies the exe.
// Stamping runs first because it changes the exe, and signing must come last.
//
// Signing runs only when a certificate is configured:
//   SIGN_CERT_SHA1            certificate already installed in the Windows certificate store, or
//   SIGN_CERT_PATH            path to a .pfx file, with SIGN_CERT_PASSWORD
//   SIGN_TIMESTAMP_URL        RFC 3161 timestamp server (required when signing)
//   SIGNTOOL_PATH             optional full path to signtool.exe (default: signtool on PATH)
//   SIGN_REQUIRED=1           fail instead of skipping when no certificate is configured (use on release builds)
//
// Note: signtool takes the .pfx password on its command line, so it is briefly visible to other
// processes on the build machine. Prefer SIGN_CERT_SHA1 on shared build agents.
import { readFile } from 'fs/promises';
import { execFileSync } from 'child_process';
import { rcedit } from 'rcedit';

const exePath = process.argv[2];
if (!exePath) {
    console.error('[stamp-win-exe] Usage: node scripts/stamp-win-exe.mjs <path-to-exe>');
    process.exit(1);
}

// The version resource and signtool only work on Windows. Packaging on a macOS agent (the PR
// pipeline) cannot run rcedit without Wine, so it skips with a warning. Release builds on Windows,
// or any build that sets SIGN_REQUIRED=1, must run this step for real.
if (process.platform !== 'win32' && process.env.SIGN_REQUIRED !== '1') {
    console.warn(`[stamp-win-exe] Skipped on ${process.platform}: version resource and signing need a Windows build host.`);
    process.exit(0);
}

const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
const fileVersion = `${pkg.version}.0`; // Windows version resources need four parts

await rcedit(exePath, {
    'version-string': {
        ProductName: 'Spark DICOM Router',
        FileDescription: 'Spark DICOM Router',
        CompanyName: 'InnovXcare',
        InternalName: 'ixc-router',
        OriginalFilename: 'ixc-router.exe',
    },
    'file-version': fileVersion,
    'product-version': fileVersion,
});
console.log(`[stamp-win-exe] Version resource set to ${fileVersion} on ${exePath}`);

const signtool = process.env.SIGNTOOL_PATH || 'signtool';
const hasCert = Boolean(process.env.SIGN_CERT_SHA1 || process.env.SIGN_CERT_PATH);

if (!hasCert) {
    if (process.env.SIGN_REQUIRED === '1') {
        console.error('[stamp-win-exe] SIGN_REQUIRED=1 but no certificate is set (SIGN_CERT_SHA1 or SIGN_CERT_PATH).');
        process.exit(1);
    }
    console.warn('[stamp-win-exe] No signing certificate configured; exe is NOT signed.');
    process.exit(0);
}

if (!process.env.SIGN_TIMESTAMP_URL) {
    console.error('[stamp-win-exe] SIGN_TIMESTAMP_URL is required when signing.');
    process.exit(1);
}

const signArgs = ['sign', '/fd', 'SHA256', '/td', 'SHA256', '/tr', process.env.SIGN_TIMESTAMP_URL, '/d', 'Spark DICOM Router'];
if (process.env.SIGN_CERT_SHA1) {
    signArgs.push('/sha1', process.env.SIGN_CERT_SHA1);
} else {
    signArgs.push('/f', process.env.SIGN_CERT_PATH, '/p', process.env.SIGN_CERT_PASSWORD ?? '');
}
signArgs.push(exePath);

execFileSync(signtool, signArgs, { stdio: 'inherit' });
execFileSync(signtool, ['verify', '/pa', '/v', exePath], { stdio: 'inherit' });
console.log(`[stamp-win-exe] Signed and verified ${exePath}`);
