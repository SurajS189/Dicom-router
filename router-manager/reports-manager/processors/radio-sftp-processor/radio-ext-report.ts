/**
 * @file radio-ext-report.ts
 * @description Radio's "Attach External Report" viewer reads a PDF from
 *              <base>\ExtReports_<Mon><YYYY>\Ext<Pt_RegNo>i<In_View>.pdf (reverse-engineered
 *              from Radiology.exe). The month and year come from Radio's report date, not
 *              the upload time.
 */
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
