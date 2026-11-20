import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { applyConfigDrop } from './config-drop';

function folders() {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cfg-drop-'));
    const configDir = path.join(root, 'systemprofile');
    const dropDir = path.join(root, 'config');
    fs.mkdirSync(configDir);
    fs.mkdirSync(dropDir);
    return { configFile: path.join(configDir, 'config.json'), dropDir };
}

test('no file in the drop folder leaves the config alone', () => {
    const { configFile, dropDir } = folders();
    fs.writeFileSync(configFile, '{"old":true}');
    assert.equal(applyConfigDrop(configFile, dropDir), 'none');
    assert.equal(fs.readFileSync(configFile, 'utf8'), '{"old":true}');
});

test('a valid file replaces the config, keeps the old one as backup, and is not applied twice', () => {
    const { configFile, dropDir } = folders();
    fs.writeFileSync(configFile, '{"old":true}');
    fs.writeFileSync(path.join(dropDir, 'config.json'), '{"new":true}');
    assert.equal(applyConfigDrop(configFile, dropDir), 'applied');
    assert.equal(fs.readFileSync(configFile, 'utf8'), '{"new":true}');
    assert.equal(fs.readFileSync(path.join(path.dirname(configFile), 'config.backup.json'), 'utf8'), '{"old":true}');
    assert.equal(fs.existsSync(path.join(dropDir, 'config.json')), false);
    assert.equal(applyConfigDrop(configFile, dropDir), 'none');
});

test('an invalid file is rejected, stays in the drop folder, and the current config is kept', () => {
    const { configFile, dropDir } = folders();
    fs.writeFileSync(configFile, '{"old":true}');
    fs.writeFileSync(path.join(dropDir, 'config.json'), '{"new": ');
    assert.equal(applyConfigDrop(configFile, dropDir), 'rejected');
    assert.equal(fs.readFileSync(configFile, 'utf8'), '{"old":true}');
    assert.equal(fs.existsSync(path.join(dropDir, 'config.json')), true);
});

test('a valid file with no current config is applied without a backup', () => {
    const { configFile, dropDir } = folders();
    fs.writeFileSync(path.join(dropDir, 'config.json'), '{"new":true}');
    assert.equal(applyConfigDrop(configFile, dropDir), 'applied');
    assert.equal(fs.existsSync(path.join(path.dirname(configFile), 'config.backup.json')), false);
});
