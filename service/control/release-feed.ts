import { parseDocument } from 'yaml';
import { OperatorError } from './local-diagnostics';

export const windowsFeed = 'https://api.my-spark.ai/prd/builds/latest-dicom-win-x86.yml';

const semver = /^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})(?:-([a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)*))?$/;

export function isReleaseVersion(value: unknown): value is string {
    if (typeof value !== 'string' || value.length > 80) return false;
    const match = semver.exec(value);
    return Boolean(match && !match[4]?.split('.').some(part => /^0\d+$/.test(part)));
}

export function isNewerRelease(candidate: string, current: string): boolean {
    const [candidateCore, candidatePre] = candidate.split(/-(.*)/);
    const [currentCore, currentPre] = current.split(/-(.*)/);
    const candidateNumbers = candidateCore.split('.').map(Number);
    const currentNumbers = currentCore.split('.').map(Number);
    const firstDifference = candidateNumbers.findIndex((part, index) => part !== currentNumbers[index]);
    if (firstDifference !== -1) return candidateNumbers[firstDifference] > currentNumbers[firstDifference];
    if (!candidatePre || !currentPre) return !candidatePre && Boolean(currentPre);
    const left = candidatePre.split('.');
    const right = currentPre.split('.');
    for (let index = 0; index < Math.min(left.length, right.length); index++) {
        if (left[index] === right[index]) continue;
        const leftNumeric = /^\d+$/.test(left[index]);
        const rightNumeric = /^\d+$/.test(right[index]);
        if (leftNumeric && rightNumeric) return BigInt(left[index]) > BigInt(right[index]);
        if (leftNumeric !== rightNumeric) return !leftNumeric;
        return left[index] > right[index];
    }
    return left.length > right.length;
}

export const macFeed = 'https://api.my-spark.ai/prd/builds/latest-dicom-mac-arm64.yml';

export type FeedRelease = { version: string; url: string; sha512: string };

function parseReleaseFeed(contents: string, feed: string, extension: 'exe' | 'pkg'): FeedRelease {
    const doc = parseDocument(contents);
    if (doc.errors.length) throw new OperatorError('The release feed is invalid.');
    const data = doc.toJS({ maxAliasCount: 0 });
    const { version, path: filename, sha512 } = data ?? {};
    // Accept only a same-directory installer filename. Redirects are also disabled when downloading.
    const installer = new RegExp(`^[a-zA-Z0-9][a-zA-Z0-9._-]{0,180}\\.${extension}$`, 'i');
    if (!isReleaseVersion(version) || typeof filename !== 'string' || !installer.test(filename) ||
        typeof sha512 !== 'string' || !/^[A-Za-z0-9+/]{86}==$/.test(sha512) ||
        Buffer.from(sha512, 'base64').toString('base64') !== sha512) {
        throw new OperatorError('The release feed is missing a valid version, installer path, or SHA-512 checksum.');
    }
    return { version, url: new URL(filename, feed).href, sha512 };
}

export const parseWindowsRelease = (contents: string) => parseReleaseFeed(contents, windowsFeed, 'exe');
export const parseMacRelease = (contents: string) => parseReleaseFeed(contents, macFeed, 'pkg');

export const macPackageIdentifier = 'com.innovxcare.sparkrouter';

// `pkgutil --check-signature` lists the leaf (signing) certificate first, so its fingerprint is the first one printed.
export function parsePackageSignerSha256(output: string): string | undefined {
    return /SHA256 Fingerprint:\s*((?:[0-9A-Fa-f]{2}\s*){32})/.exec(output)?.[1].replace(/\s+/g, '').toUpperCase();
}

// Reads the component identifier and version from an expanded package's PackageInfo.
export function parsePackageInfo(xml: string): { identifier?: string; version?: string } {
    const tag = /<pkg-info\b[^>]*>/.exec(xml)?.[0] ?? '';
    const attribute = (name: string) => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
    return { identifier: attribute('identifier'), version: attribute('version') };
}
