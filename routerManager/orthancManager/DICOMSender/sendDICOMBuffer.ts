import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { loggerService } from '../../utilities';
import { getDicomDictPath, getStorescuPath } from '../initOrthanc';

export interface DicomTarget {
    ip: string;
    port: number;
    aeTitle?: string;
}

export async function sendDicomBuffer(dcmBuffer: Uint8Array, target: DicomTarget): Promise<void> {
    const { ip, port, aeTitle } = target;

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dicom-'));
    const dcmPath = path.join(tmpDir, 'instance.dcm');

    try {
        fs.writeFileSync(dcmPath, Buffer.from(dcmBuffer));

        const args: string[] = [];

        if (aeTitle) {
            args.push('-aec', aeTitle);
        }

        args.push(ip, String(port), dcmPath);

        const storescuPath = getStorescuPath();
        loggerService.info(`Using storescu at: ${storescuPath}`);
        loggerService.info(`storescu ${args.join(' ')}`);

        await new Promise<void>((resolve, reject) => {
            const proc = spawn(storescuPath, args, {
                stdio: ['ignore', 'pipe', 'pipe'],
                env: {
                    ...process.env,
                    DCMDICTPATH: getDicomDictPath(),
                },
            });

            proc.stdout.on('data', (data) => loggerService.info(`storescu stdout: ${data.toString()}`));

            proc.stderr.on('data', (data) => loggerService.warn(`storescu stderr: ${data.toString()}`));

            proc.on('error', reject);

            proc.on('close', (code) => {
                if (code === 0) {
                    resolve();
                } else {
                    reject(new Error(`storescu exited with code ${code}`));
                }
            });
        });
    } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
    }
}
