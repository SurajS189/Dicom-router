/**
 * @file config-editor.ts
 * @description Terminal editor for config.json, shown when the operator presses C
 *              during the startup countdown.
 *
 * Deliberately synchronous and dependency-free: it runs inside `loadConfigFile()`,
 * before ENVIRONMENT exists and before any queue or server has started, so there is
 * nothing to await against and no logger to write to yet.
 *
 * Only scalar top-level settings are editable. CONFIGURATION_SERVICE and
 * DICOM_MODALITIES are shown as a summary — editing a routing table field-by-field
 * through a terminal invites a half-written source that fails at boot, and those are
 * better set by editing the file directly.
 */

import fs from 'fs';
import CONSTANT from '../utilities/constant';
import { readLineFromConsole, selectAndSavePackagedConfigFile } from './packaged-config-selector';

/** Values matching these are never printed — the operator sees a mask instead. */
const SECRET_KEY_PATTERN = /PASSWORD|SECRET|API_KEY|KEY_HASH|TOKEN$/i;

type Scalar = string | number | boolean;
type ConfigRecord = Record<string, unknown>;

function isScalar(value: unknown): value is Scalar {
    return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean';
}

function maskIfSecret(key: string, value: Scalar): string {
    if (SECRET_KEY_PATTERN.test(key) && typeof value === 'string' && value.length > 0) {
        return '*'.repeat(Math.min(value.length, CONSTANT.CONFIG_EDITOR.MASK_LENGTH));
    }
    return String(value);
}

/** Keep an edited value the same type as the one it replaces, so ports stay numbers. */
function coerceToTypeOf(previous: Scalar, input: string): Scalar | undefined {
    if (typeof previous === 'number') {
        const n = Number(input);
        return Number.isFinite(n) ? n : undefined;
    }

    if (typeof previous === 'boolean') {
        const normalized = input.trim().toLowerCase();
        if (['true', 'y', 'yes', '1'].includes(normalized)) return true;
        if (['false', 'n', 'no', '0'].includes(normalized)) return false;
        return undefined;
    }

    return input;
}

/** One-line summary for the structures that are shown but not editable here. */
function describeStructures(config: ConfigRecord): string[] {
    const service = (config.CONFIGURATION_SERVICE ?? {}) as { SOURCES?: unknown[]; DESTINATIONS?: unknown[] };
    const sources = service.SOURCES ?? [];
    const destinations = service.DESTINATIONS ?? [];
    const modalities = Object.keys((config.DICOM_MODALITIES ?? {}) as object);

    const sourceTypes = sources.map((s) => `${(s as any)?.UNIQUE_SOURCE_ID}(${(s as any)?.TYPE})`).join(', ') || 'none';
    const destTypes = destinations.map((d) => `${(d as any)?.DEST_ID}(${(d as any)?.TYPE})`).join(', ') || 'none';

    return [
        `     SOURCES ............... ${sources.length} — ${sourceTypes}`,
        `     DESTINATIONS .......... ${destinations.length} — ${destTypes}`,
        `     DICOM_MODALITIES ...... ${modalities.length} — ${modalities.join(', ') || 'none'}`,
    ];
}

function render(config: ConfigRecord, keys: string[]): void {
    console.info('');
    console.info('  Spark Router — Configuration');
    console.info(`  ${'-'.repeat(64)}`);

    keys.forEach((key, index) => {
        const shown = maskIfSecret(key, config[key] as Scalar);
        const label = `${String(index + 1).padStart(3)}  ${key} `.padEnd(46, '.');
        console.info(`${label} ${shown}`);
    });

    console.info('');
    console.info('  Read-only here — edit config.json directly to change these:');
    describeStructures(config).forEach((line) => console.info(line));
    console.info('');
    console.info('  [number] edit a setting   [s] save & start   [q] start without saving');
    console.info('  [f] load a packaged configuration file');
    console.info('');
}

function editOne(config: ConfigRecord, key: string): void {
    const current = config[key] as Scalar;

    console.info('');
    console.info(`  ${key}`);
    console.info(`  current: ${maskIfSecret(key, current)}`);
    console.info(`  type   : ${typeof current}`);
    console.info('  new value (press Enter alone to keep the current one):');
    process.stdout.write('  > ');

    const input = readLineFromConsole();
    if (input === '') {
        console.info('  unchanged.');
        return;
    }

    const coerced = coerceToTypeOf(current, input);
    if (coerced === undefined) {
        console.info(`  Not a valid ${typeof current} — leaving ${key} unchanged.`);
        return;
    }

    config[key] = coerced;
    console.info(`  ${key} set to ${maskIfSecret(key, coerced)} (not saved yet — press s to save).`);
}

function save(configFile: string, config: ConfigRecord): boolean {
    try {
        // Written whole rather than patched, so the file on disk always matches what
        // was just displayed. Saving with nothing changed is a no-op rewrite, which is
        // the point: it lets an operator confirm the file is well-formed and writable.
        fs.writeFileSync(configFile, `${JSON.stringify(config, null, 2)}\n`, 'utf-8');
        console.info(`  Saved to ${configFile}`);
        return true;
    } catch (error) {
        console.info(`  Could not save: ${(error as Error)?.message}`);
        console.info('  Starting with the configuration already on disk.');
        return false;
    }
}

/**
 * Show the editor and block until the operator starts the router.
 *
 * Returns only when they choose to continue; the caller then re-reads the file, so a
 * save made here is what the router boots with.
 */
export function runConfigEditor(configFile: string): void {
    let config: ConfigRecord;

    try {
        config = JSON.parse(fs.readFileSync(configFile, 'utf-8')) as ConfigRecord;
    } catch (error) {
        console.info(`Could not read ${configFile}: ${(error as Error)?.message}`);
        console.info('Starting with defaults.');
        return;
    }

    const keys = Object.keys(config).filter((key) => isScalar(config[key])).sort();

    for (;;) {
        render(config, keys);
        process.stdout.write('  > ');
        const choice = readLineFromConsole().trim().toLowerCase();

        if (choice === 'q') {
            console.info('  Starting without saving.');
            return;
        }

        if (choice === 's') {
            save(configFile, config);
            return;
        }

        if (choice === 'f') {
            selectAndSavePackagedConfigFile(configFile, false);
            return;
        }

        const index = Number(choice);
        if (Number.isInteger(index) && index >= 1 && index <= keys.length) {
            editOne(config, keys[index - 1]);
        } else if (choice !== '') {
            console.info('  Not a listed option.');
        }
    }
}
