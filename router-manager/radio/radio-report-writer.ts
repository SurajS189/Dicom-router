import sql from 'mssql';
import { getPool } from './radio-client';
import { loggerService } from '../utilities';

export async function markReportGenerated(ptRegNo: string, typeOfInvest: string): Promise<number> {
    const pool = await getPool();
    const result = await pool.request()
        .input('ptRegNo', sql.NVarChar, ptRegNo)
        .input('typeOfInvest', sql.Int, Number(typeOfInvest))
        .query('UPDATE dbo.tblPt_Invest SET Report_Status = 1 WHERE Pt_RegNo = @ptRegNo AND Type_of_Invest = @typeOfInvest');
    const updated = result.rowsAffected[0] ?? 0;
    if (updated === 0) loggerService.warn(`RIS-FILE: UPDATE matched 0 rows (Pt_RegNo=${ptRegNo}, Type_of_Invest=${typeOfInvest})`);
    return updated;
}
