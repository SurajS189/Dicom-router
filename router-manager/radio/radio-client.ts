import sql from 'mssql';
import { inspect } from 'util';
import { ENVIRONMENT } from '../configuration-manager';
import { CONSTANT, loggerService } from '../utilities';

/**
 * One row of the RIS query = ONE STUDY (one tblPt_Invest row), not one visit.
 * Field names are the query's aliases, not the legacy column names.
 */
export interface RisStudyRow {
    VisitId: string;            // Pt_RegNo — per-visit registration no., also the watermark
    AccNo: number | null;       // 0 for almost every row in this RIS, hence not a key
    StudyId: number | null;     // Invest_No — NOT unique within a visit
    DeptNo: number | null;      // Type_of_Invest — with VisitId, the unique study key
    ProcedureName: string | null;
    ViewName: string | null;    // Invest_View.InvestView_InView — the "View" next to Scan/Test in Radio
    StatStatus: boolean | null;
    StudyDate: Date | string | null;
    PatientName: string | null;
    Sex: string | null;
    Age: string | number | null;
    Mobile: string | null;
    Email: string | null;
    CompanyName: string | null;
    ReferringDoctor: string | null;
    ReferringInstitution: string | null;
    ReferringAddress: string | null;
    RelativeName: string | null;
    HistoryText: string | null;
    PrescriptionText: string | null;
    PNDTNo: string | null;
    PNDTYNo: string | null;
    PatientUId: string | null;
    DOB: Date | string | null;
    PatientAddress: string | null;
    Aadhaar: string | null;
}

const config: sql.config = {
    user: ENVIRONMENT.RADIO_DB_USER,
    password: ENVIRONMENT.RADIO_DB_PASSWORD,
    server: ENVIRONMENT.RADIO_DB_HOST || 'localhost',
    port: ENVIRONMENT.RADIO_DB_PORT,
    database: ENVIRONMENT.RADIO_DB_NAME,
    /*
     * A legacy RIS SQL Server offers only TLS 1.0, and SQL Server encrypts the LOGIN
     * packet whatever `encrypt` says — so the handshake happens either way and Node 24's
     * OpenSSL 3 rejects it outright (ERR_SSL_UNSUPPORTED_PROTOCOL). Both settings below
     * are required: SECLEVEL 0 because OpenSSL 3 bars TLS 1.0's cipher suites even once
     * the protocol version is allowed.
     *
     * This is a floor, not a forced downgrade — a server that can do TLS 1.2 still
     * negotiates it. Applied unconditionally because a RIS old enough to need this is
     * the only thing this client ever talks to.
     */
    options: {
        encrypt: true,
        trustServerCertificate: true,
        cryptoCredentialsDetails: { minVersion: 'TLSv1', ciphers: 'DEFAULT:@SECLEVEL=0' },
    },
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

/**
 * Drop the pool so the next call reconnects.
 *
 * The old pool MUST be closed, not just dereferenced: it holds up to `pool.max` live TDS
 * sockets, and this runs on every poll failure. Dereferencing alone orphans those sockets
 * and a flapping RIS would exhaust the server's connection limit over a few hours.
 * Closing is best-effort and never throws — the caller is already handling an error.
 */
export function dropPool(): void {
    const previous = pool;
    pool = null;
    void previous?.close().catch((err) => loggerService.warn(`RADIO: error closing SQL pool: ${inspect(err)}`));
}


export async function queryRisStudies(lastSeen: string): Promise<RisStudyRow[]> {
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
        d.Investigation     AS ProcedureName,   -- Scan/Test; modality is derived from this in code
        iv.InvestView_InView AS ViewName,       -- View, e.g. 'LUMBAR SPINE'
        pti.Report_Status   AS StatStatus,
        ptd.Pt_Rep_Date     AS StudyDate,

        -- demographics (tblPt_Details is the populated table; Pt_Reg is empty here)
        ptd.Pt_Name         AS PatientName,
        ptd.Pt_Sex          AS Sex,
        ptd.Pt_Age          AS Age,
        ptd.TelNo           AS Mobile,
        reg.email           AS Email,            -- email lives on Pt_Reg (not tblPt_Details) in the live DB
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
        NULL                AS PNDTYNo,          -- not in live DB (only PNDTNo); ponytail: add when schema has it

        -- patient master via Pt_Link -> Pt_Reg: NULL if Pt_Reg is empty
        reg.UId             AS PatientUId,
        NULL                AS DOB,              -- not in live DB (only Age); ponytail: add when schema has it
        reg.Address         AS PatientAddress,
        NULL                AS Aadhaar           -- not in live DB; ponytail: add when schema has it
    FROM dbo.tblPt_Details ptd
    LEFT JOIN dbo.tblPt_Invest pti ON pti.Pt_RegNo = ptd.Pt_RegNo
    LEFT JOIN dbo.Dept        d    ON d.Dept_No    = pti.Type_of_Invest
    LEFT JOIN dbo.Invest_View iv   ON iv.View_No   = pti.In_View   -- View_No verified unique: can't multiply rows
    OUTER APPLY (
        SELECT TOP 1 adr.FP, adr.CentreName, adr.Address
        FROM dbo.RefDr rd
        JOIN dbo.Addresses adr ON adr.Entry_No = rd.RefDr
        WHERE rd.Pt_RegNo = ptd.Pt_RegNo
        ORDER BY rd.Category                 -- primary referrer first
    ) ref
    OUTER APPLY (
        SELECT TOP 1 p.Fa_Hus_Name, p.USGFindings, p.RxGiven, p.PNDTNo
        FROM dbo.PNDT_F p
        WHERE p.Pt_RegNo = ptd.Pt_RegNo
    ) pndt
    OUTER APPLY (
        SELECT TOP 1 pr.UId, pr.Address, pr.email
        FROM dbo.Pt_Link pl
        JOIN dbo.Pt_Reg pr ON pr.PId = pl.PId
        WHERE pl.Pt_RegNo = ptd.Pt_RegNo
    ) reg
    WHERE ptd.Pt_RegNo > @lastSeen
    ORDER BY ptd.Pt_RegNo;
  `);
    return result.recordset as RisStudyRow[];
}

/** Radio's report date for one registration number (read-only). Null when Radio has none. */
export async function getRisReportDate(ptRegNo: string): Promise<Date | null> {
    const pool = await getPool();
    const result = await pool.request()
        .input('regNo', sql.NVarChar(50), ptRegNo)
        .query('SELECT TOP 1 Pt_Rep_Date AS ReportDate FROM dbo.tblPt_Details WHERE Pt_RegNo = @regNo');
    return result.recordset[0]?.ReportDate ?? null;
}
