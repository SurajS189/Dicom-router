/**
 * @file radio-ext-report.ts
 * @description Radio's "Attach External Report" viewer reads a PDF from
 *              <base>\ExtReports_<Mon><YYYY>\Ext<Pt_RegNo>i<In_View>.pdf (reverse-engineered
 *              from Radiology.exe). The month and year come from Radio's report date, not
 *              the upload time.
 */
import fs from 'fs/promises';
import path from 'path';
import { RadioSftpDestination } from '../../../models-manager/configuration-service.model';
import { sftpReplace } from '../../../utilities/sftp-util';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Radio's base folder, the parent of the Reports_ folders. Default is the Radio PC's install. */
export const RADIO_BASE_DEFAULT = 'C:\\Shree International\\Radio';

export function extFolderName(reportDate: Date): string {
    return `ExtReports_${MONTHS[reportDate.getMonth()]}${reportDate.getFullYear()}`;
}

export function extReportPath(regNo: string, inView: number | string, reportDate: Date, base: string = RADIO_BASE_DEFAULT): string {
    return `${base}\\${extFolderName(reportDate)}\\Ext${regNo}i${inView}.pdf`;
}

/** Uploads the same PDF bytes to Radio's External Report folder, replacing any earlier copy. */
export async function uploadExternalPdf(dest: RadioSftpDestination, regNo: string, inView: number | string, reportDate: Date, pdf: Buffer): Promise<string> {
    // Same folder the .doc/.pdf deliveries use: REMOTE_DIR is `<base>/Reports_..._PDFs`.
    const base = dest.REMOTE_DIR.replace(/[\\/]+$/, '').replace(/[\\/][^\\/]+$/, '');
    await sftpReplace(dest, `${base}/${extFolderName(reportDate)}`, `Ext${regNo}i${inView}.pdf`, pdf);
    return extReportPath(regNo, inView, reportDate, base);
}

/**
 * Same copy for a Radio PC that is also the router (a file destination, no SFTP).
 * Creates the ExtReports folder when missing, writes `<name>.part`, then renames over any old copy.
 */
export async function writeExternalPdfLocal(baseDir: string, regNo: string, inView: number | string, reportDate: Date, pdf: Buffer): Promise<string> {
    const dir = path.join(baseDir, extFolderName(reportDate));
    const target = path.join(dir, `Ext${regNo}i${inView}.pdf`);
    await fs.mkdir(dir, { recursive: true });
    const part = `${target}.part`;
    try {
        await fs.writeFile(part, pdf);
        await fs.rename(part, target);
    } catch (err) {
        await fs.rm(part, { force: true });
        throw err;
    }
    return target;
}

const MONTHS_UPPER = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

/** Radio's Word and PDF folders under the parent folder: Reports_OCT2026 or Reports_OCT2026_PDFs. */
export function reportsFolderName(reportDate: Date, pdf: boolean): string {
    return `Reports_${MONTHS_UPPER[reportDate.getMonth()]}${reportDate.getFullYear()}${pdf ? '_PDFs' : ''}`;
}

/** Fills the {MMMYYYY} part of a configured folder from Radio's report date, e.g. Reports_OCT2026_PDFs. */
export function monthDirFor(dir: string, reportDate: Date): string {
    return dir.replace('{MMMYYYY}', `${MONTHS_UPPER[reportDate.getMonth()]}${reportDate.getFullYear()}`);
}
