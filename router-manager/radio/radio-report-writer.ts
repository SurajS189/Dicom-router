import sql from 'mssql';
import { getPool } from './radio-client';
import { loggerService } from '../utilities';

/**
 * Flag a study as reported in the RIS.
 *
 * `Report_Status` is the RIS's ONLY signal that a report exists for a study, so a write
 * that matches nothing is a real delivery failure, not a warning: the PDF would sit in
 * the reports folder invisible to the RIS while the router recorded the report as
 * delivered. It therefore throws, letting withRetry retry and the queue mark the delivery
 * FAILED rather than silently reporting success.
 */
export async function markReportGenerated(ptRegNo: string, typeOfInvest: string): Promise<number> {
    const deptNo = Number(typeOfInvest);
    if (!Number.isInteger(deptNo)) {
        // external_id is built as `${Pt_RegNo}-${Type_of_Invest}`; a non-numeric suffix
        // means the row was written by something other than the RADIO mapper.
        throw new Error(`RIS-SFTP: refusing to flag report — Type_of_Invest '${typeOfInvest}' is not an integer (Pt_RegNo=${ptRegNo})`);
    }

    const pool = await getPool();
    const result = await pool
        .request()
        .input('ptRegNo', sql.NVarChar, ptRegNo)
        .input('typeOfInvest', sql.Int, deptNo)
        .query('UPDATE dbo.tblPt_Invest SET Report_Status = 1 WHERE Pt_RegNo = @ptRegNo AND Type_of_Invest = @typeOfInvest');

    const updated = result.rowsAffected[0] ?? 0;
    if (updated === 0) {
        throw new Error(`RIS-SFTP: report flag matched 0 rows (Pt_RegNo=${ptRegNo}, Type_of_Invest=${deptNo}) — the RIS will not show this report`);
    }

    loggerService.info(`RIS-SFTP: flagged Report_Status=1 for Pt_RegNo=${ptRegNo} Type_of_Invest=${deptNo}`);
    return updated;
}
