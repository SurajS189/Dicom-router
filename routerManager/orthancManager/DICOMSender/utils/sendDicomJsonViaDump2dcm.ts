// file: sendDicomJsonViaDump2dcm.ts
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { getDicomDictPath, getDump2dcmPath, getStorescuPath } from '../../initOrthanc';
import { CONSTANT, loggerService } from '../../../utilities';
import { serializeDicomJsonToDumpTxt } from './mapDicomJsonToText.util';

export async function sendDicomJsonViaDump2dcm(dicomJson: Record<string, any>, ip: string, port: number, aeTitle?: string): Promise<void> {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dicom-'));
    const txtPath = path.join(tmpDir, 'instance.txt');
    const dcmPath = path.join(tmpDir, 'instance.dcm');

    try {
        // Serialize to DCMTK dump format
        const dumpTxt = serializeDicomJsonToDumpTxt(dicomJson);
        fs.writeFileSync(txtPath, dumpTxt, 'utf8');

        const env = {
            ...process.env,
            DCMDICTPATH: getDicomDictPath(),
        };

        // dump2dcm
        const maxLineLength = CONSTANT.REPORTS.REPORT_PDF_SIZE_LIMIT_MB * 1024 * 1024;
        await runCommand(getDump2dcmPath(), [`+l`, `${maxLineLength}`, txtPath, dcmPath], env);

        // storescu
        const args: string[] = [];
        if (aeTitle) args.push('-aec', aeTitle);
        args.push(ip, String(port), dcmPath);

        await runCommand(getStorescuPath(), args, env);

        loggerService.info(`DICOM instance sent to ${ip}:${port}`);
    } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
    }
}

async function runCommand(cmd: string, args: string[], env?: Record<string, string>): Promise<void> {
    return new Promise<void>((resolve, reject) => {
        const proc = spawn(cmd, args, {
            stdio: ['ignore', 'pipe', 'pipe'],
            env,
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
