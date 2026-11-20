/**
 * @file config-drop.ts
 * @description Applies a new config.json dropped into C:\IXCRouter\config (Windows).
 *              A valid file replaces the current config, and the old one is kept as
 *              config.backup.json. The applied file is renamed to config.applied.json so it
 *              is not applied again on the next start. An invalid file is left in place and the
 *              current config is kept, so the router always starts.
 */
import fs from 'fs';
import path from 'path';

export type ConfigDropResult = 'none' | 'applied' | 'rejected';

export function applyConfigDrop(configFile: string, dropDir: string): ConfigDropResult {
    const dropFile = path.join(dropDir, 'config.json');
    if (!fs.existsSync(dropFile)) {
        return 'none';
    }

    let text: string;
    try {
        text = fs.readFileSync(dropFile, 'utf8');
        JSON.parse(text);
    } catch (err) {
        console.warn(`Config drop rejected: ${dropFile} is not valid JSON (${err instanceof Error ? err.message : err}). The current config is kept.`);
        return 'rejected';
    }

    try {
        if (fs.existsSync(configFile)) {
            fs.copyFileSync(configFile, path.join(path.dirname(configFile), 'config.backup.json'));
        }
        fs.writeFileSync(configFile, text, 'utf8');
        fs.renameSync(dropFile, path.join(dropDir, 'config.applied.json'));
    } catch (err) {
        console.warn(`Config drop failed: ${err instanceof Error ? err.message : err}. The current config is kept.`);
        return 'rejected';
    }

    console.info(`Config drop applied: ${dropFile} is now the router config. The previous config is in config.backup.json.`);
    return 'applied';
}
