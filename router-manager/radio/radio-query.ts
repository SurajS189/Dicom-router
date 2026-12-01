/**
 * Builds the RIS poll query from the columns the live database actually has.
 *
 * - CORE columns (identity and join keys): if one is missing the poll cannot work, so this throws
 *   with the list of missing columns.
 * - Everything else is OPTIONAL: a missing column is selected as NULL and reported in `missing`,
 *   so the poll keeps running. The mapper already treats NULL as "no value".
 *
 * ponytail: a missing whole table shows up as its join-key columns being missing, so it is
 * caught by the core check. No separate table-level path. Add one when a site lacks a table.
 */

/** Lower-case "table.column" keys, e.g. "pt_reg.email". Built from INFORMATION_SCHEMA. */
export type RisSchema = ReadonlySet<string>;

export const RIS_CORE_COLUMNS: readonly string[] = [
    'tblPt_Details.Pt_RegNo', 'tblPt_Details.Pt_Rep_Date', 'tblPt_Details.Pt_Name',
    'tblPt_Invest.Pt_RegNo', 'tblPt_Invest.Invest_No', 'tblPt_Invest.Type_of_Invest',
    'tblPt_Invest.In_View', 'tblPt_Invest.Report_Status',
    'Dept.Dept_No', 'Dept.Investigation',
    'Invest_View.View_No',
    'RefDr.Pt_RegNo', 'RefDr.RefDr', 'RefDr.Category',
    'Addresses.Entry_No',
    'PNDT_F.Pt_RegNo',
    'Pt_Link.Pt_RegNo', 'Pt_Link.PId',
    'Pt_Reg.PId',
];

export function schemaKey(table: string, column: string): string {
    return `${table}.${column}`.toLowerCase();
}

export function buildRisQuery(schema: RisSchema): { sql: string; missing: string[] } {
    const missingCore = RIS_CORE_COLUMNS.filter((k) => !schema.has(k.toLowerCase()));
    if (missingCore.length > 0) {
        throw new Error(`RIS schema is missing required column(s): ${missingCore.join(', ')}`);
    }

    const missing: string[] = [];
    // Selects `alias.column AS out` when the column exists, otherwise `NULL AS out` and records it.
    const col = (table: string, alias: string, column: string, out: string = column): string => {
        if (schema.has(schemaKey(table, column))) return `${alias}.${column} AS ${out}`;
        missing.push(`${table}.${column}`);
        return `NULL AS ${out}`;
    };

    // Email lives on tblPt_Details in some copies of the RIS and on Pt_Reg in the live one.
    const emailSelect = schema.has(schemaKey('tblPt_Details', 'email'))
        ? 'ptd.email AS Email'
        : col('Pt_Reg', 'reg', 'email', 'Email');

    const sql = `
    SELECT
        -- one row per investigation (study)
        ptd.Pt_RegNo        AS VisitId,
        ${col('tblPt_Details', 'ptd', 'Acc_No', 'AccNo')},
        pti.Invest_No       AS StudyId,
        pti.Type_of_Invest  AS DeptNo,
        d.Investigation     AS ProcedureName,
        ${col('Invest_View', 'iv', 'InvestView_InView', 'ViewName')},
        pti.Report_Status   AS StatStatus,
        ptd.Pt_Rep_Date     AS StudyDate,

        -- demographics
        ptd.Pt_Name         AS PatientName,
        ${col('tblPt_Details', 'ptd', 'Pt_Sex', 'Sex')},
        ${col('tblPt_Details', 'ptd', 'Pt_Age', 'Age')},
        ${col('tblPt_Details', 'ptd', 'TelNo', 'Mobile')},
        ${emailSelect},
        ${col('tblPt_Details', 'ptd', 'Accu', 'CompanyName')},

        -- referring doctor: ONE per visit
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
    LEFT JOIN dbo.Invest_View iv   ON iv.View_No   = pti.In_View
    OUTER APPLY (
        SELECT TOP 1 ${col('Addresses', 'adr', 'FP')}, ${col('Addresses', 'adr', 'CentreName')}, ${col('Addresses', 'adr', 'Address')}
        FROM dbo.RefDr rd
        JOIN dbo.Addresses adr ON adr.Entry_No = rd.RefDr
        WHERE rd.Pt_RegNo = ptd.Pt_RegNo
        ORDER BY rd.Category
    ) ref
    OUTER APPLY (
        SELECT TOP 1 ${col('PNDT_F', 'p', 'Fa_Hus_Name')}, ${col('PNDT_F', 'p', 'USGFindings')}, ${col('PNDT_F', 'p', 'RxGiven')}, ${col('PNDT_F', 'p', 'PNDTNo')}, ${col('PNDT_F', 'p', 'PNDTYNo')}
        FROM dbo.PNDT_F p
        WHERE p.Pt_RegNo = ptd.Pt_RegNo
    ) pndt
    OUTER APPLY (
        SELECT TOP 1 ${col('Pt_Reg', 'pr', 'UId')}, ${col('Pt_Reg', 'pr', 'DOB')}, ${col('Pt_Reg', 'pr', 'Address')}, ${col('Pt_Reg', 'pr', 'Aadhar')}, ${col('Pt_Reg', 'pr', 'email')}
        FROM dbo.Pt_Link pl
        JOIN dbo.Pt_Reg pr ON pr.PId = pl.PId
        WHERE pl.Pt_RegNo = ptd.Pt_RegNo
    ) reg
    WHERE ptd.Pt_RegNo > @lastSeen
    ORDER BY ptd.Pt_RegNo;
  `;

    return { sql, missing: [...new Set(missing)] };
}
