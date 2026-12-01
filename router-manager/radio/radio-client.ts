import sql from 'mssql';
import { inspect } from 'util';
import { ENVIRONMENT } from '../configuration-manager';
import { CONSTANT, loggerService } from '../utilities';
import { buildRisQuery, schemaKey } from './radio-query';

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
    risQuery = null;   // re-read the schema on the next connection
    void previous?.close().catch((err) => loggerService.warn(`RADIO: error closing SQL pool: ${inspect(err)}`));
}


let risQuery: { sql: string; missing: string[] } | null = null;

/**
 * Reads the live schema once per connection, then builds the poll query from it.
 * ponytail: a column change on the RIS side takes effect only after a reconnect (dropPool).
 * Re-read on every poll if sites start changing schema while the router runs.
 */
async function getRisQuery(p: sql.ConnectionPool): Promise<{ sql: string; missing: string[] }> {
    if (risQuery) return risQuery;
    const cols = await p.request().query(`SELECT TABLE_NAME, COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = 'dbo'`);
    const schema = new Set<string>(cols.recordset.map((c) => schemaKey(c.TABLE_NAME, c.COLUMN_NAME)));
    const built = buildRisQuery(schema);   // throws on a missing core column; nothing is cached then
    if (built.missing.length > 0) {
        loggerService.warn(`RADIO: optional RIS columns not found, read as NULL: ${built.missing.join(', ')}`);
    }
    risQuery = built;
    return built;
}

export async function queryRisStudies(lastSeen: string): Promise<RisStudyRow[]> {
    const p = await getPool();
    const { sql: query } = await getRisQuery(p);
    const result = await p.request()
        .input('lastSeen', sql.NVarChar, lastSeen)
        .query(query);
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
