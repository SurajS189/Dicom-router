import sql from 'mssql';
import { ENVIRONMENT } from '../configuration-manager';
import { CONSTANT } from '../utilities';

const config: sql.config = {
    user: ENVIRONMENT.RADIO_DB_USER,
    password: ENVIRONMENT.RADIO_DB_PASSWORD,
    server: ENVIRONMENT.RADIO_DB_HOST || 'localhost',
    port: ENVIRONMENT.RADIO_DB_PORT,
    database: ENVIRONMENT.RADIO_DB_NAME,
    options: { encrypt: true, trustServerCertificate: true },
    pool: { max: 4, min: 0, idleTimeoutMillis: 30000 },
    connectionTimeout: 10000,   // fail fast if the RIS host is unreachable
    requestTimeout: 20000,      // don't let a slow/hung query freeze the poller forever
};

// Poll cadence from config — used by the poller's setInterval.
export const POLL_INTERVAL_MS: number = ENVIRONMENT.RADIO_POLL_INTERVAL_MS ?? CONSTANT.RADIO.POLL_INTERVAL_MS;

let pool: sql.ConnectionPool | null = null;

export async function getPool(): Promise<sql.ConnectionPool> {
    if (pool && pool.connected) return pool;
    pool = await new sql.ConnectionPool(config).connect();
    return pool;
}

export function dropPool(): void { pool = null; }


export async function queryRisStudies(lastSeen: string) {
    const pool = await getPool();
    const result = await pool.request()
        .input('lastSeen',sql.NVarChar,lastSeen)
        .query(`
    SELECT
        -- one row per investigation (study)
        ptd.Pt_RegNo        AS VisitId,
        ptd.Acc_No          AS AccNo,
        pti.Invest_No       AS StudyId,
        pti.Type_of_Invest  AS DeptNo,
        d.Investigation     AS ProcedureName,   -- derive modality/anatomy from this in code
        pti.Report_Status   AS StatStatus,
        ptd.Pt_Rep_Date     AS StudyDate,

        -- demographics (tblPt_Details is the populated table; Pt_Reg is empty here)
        ptd.Pt_Name         AS PatientName,
        ptd.Pt_Sex          AS Sex,
        ptd.Pt_Age          AS Age,
        ptd.TelNo           AS Mobile,
        ptd.email           AS Email,
        ptd.Accu            AS CompanyName,      -- partial / verify

        -- referring doctor: ONE per visit (de-duplicated)
        ref.FP              AS ReferringDoctor,
        ref.CentreName      AS ReferringInstitution,
        ref.Address         AS ReferringAddress,

        -- PNDT / relative / history / prescription: ONE per visit
        pndt.Fa_Hus_Name    AS RelativeName,
        pndt.USGFindings    AS HistoryText,
        pndt.RxGiven        AS PrescriptionText,
        pndt.PNDTNo         AS PNDTNo,
        pndt.PNDTYNo        AS PNDTYNo,

        -- patient master via Pt_Link -> Pt_Reg: NULL if Pt_Reg is empty
        reg.UId             AS PatientUId,
        reg.DOB             AS DOB,
        reg.Address         AS PatientAddress,
        reg.Aadhar          AS Aadhaar
    FROM dbo.tblPt_Details ptd
    LEFT JOIN dbo.tblPt_Invest pti ON pti.Pt_RegNo = ptd.Pt_RegNo
    LEFT JOIN dbo.Dept        d    ON d.Dept_No    = pti.Type_of_Invest
    OUTER APPLY (
        SELECT TOP 1 adr.FP, adr.CentreName, adr.Address
        FROM dbo.RefDr rd
        JOIN dbo.Addresses adr ON adr.Entry_No = rd.RefDr
        WHERE rd.Pt_RegNo = ptd.Pt_RegNo
        ORDER BY rd.Category                 -- primary referrer first
    ) ref
    OUTER APPLY (
        SELECT TOP 1 p.Fa_Hus_Name, p.USGFindings, p.RxGiven, p.PNDTNo, p.PNDTYNo
        FROM dbo.PNDT_F p
        WHERE p.Pt_RegNo = ptd.Pt_RegNo
    ) pndt
    OUTER APPLY (
        SELECT TOP 1 pr.UId, pr.DOB, pr.Address, pr.Aadhar
        FROM dbo.Pt_Link pl
        JOIN dbo.Pt_Reg pr ON pr.PId = pl.PId
        WHERE pl.Pt_RegNo = ptd.Pt_RegNo
    ) reg
    WHERE ptd.Pt_RegNo > @lastSeen
    ORDER BY ptd.Pt_RegNo;
  `);
    return result.recordset;
}



