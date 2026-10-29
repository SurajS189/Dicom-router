/**
 * @file send-file-via-storescu.ts
 * @description DICOM file sender using storescu.
 * @author Quest-Global
 */

import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { getDcmencapPath, getDicomDictPath, getStorescuPath } from '../init-orthanc';
import { loggerService } from '../../utilities';

export async function sendFileViaStorescu(content: Uint8Array | string, fileExtension: 'pdf' | 'txt', kArgs: string[], ip: string, port: number, aeTitle?: string): Promise<void> {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dicom-doc-'));
    const inputPath = path.join(tmpDir, `report.${fileExtension}`);
    const dcmPath = path.join(tmpDir, `${fileExtension}-instance.dcm`);

    try {
        if (typeof content === 'string') {
            fs.writeFileSync(inputPath, content, 'utf8');
        } else {
            fs.writeFileSync(inputPath, content);
        }

        const env = {
            ...process.env,
            DCMDICTPATH: getDicomDictPath(),
        };

        await runCommand(getDcmencapPath(), [inputPath, dcmPath, ...kArgs], env);

        const scuArgs: string[] = [];
        if (aeTitle) scuArgs.push('-aec', aeTitle);
        scuArgs.push(ip, String(port), dcmPath);

        await runCommand(getStorescuPath(), scuArgs, env);
    } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
    }
}

async function runCommand(cmd: string, args: string[], env?: Record<string, string>): Promise<void> {
    return new Promise<void>((resolve, reject) => {
        const proc = spawn(cmd, args, {
            stdio: ['ignore', 'pipe', 'pipe'],
            env,
            windowsHide: true, // router runs detached (no console); without this each storescu/dcmencap run flashes a window
        });

        let stderr = '';

        proc.stderr.on('data', (d) => (stderr += d.toString('utf8')));

        proc.on('close', (code) => {
            if (code === 0) return resolve();

            if (stderr) loggerService.error(stderr.trim());
            return reject(new Error(`${cmd} exited with code ${code}`));
        });
    });
}
