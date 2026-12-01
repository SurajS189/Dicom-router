import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRisQuery, RIS_CORE_COLUMNS, schemaKey, RisSchema } from './radio-query';

// Every column the query can use, as "table.column".
const OPTIONAL_COLUMNS = [
    'tblPt_Details.Acc_No', 'tblPt_Details.Pt_Sex', 'tblPt_Details.Pt_Age', 'tblPt_Details.TelNo',
    'tblPt_Details.Accu', 'Invest_View.InvestView_InView',
    'Addresses.FP', 'Addresses.CentreName', 'Addresses.Address',
    'PNDT_F.Fa_Hus_Name', 'PNDT_F.USGFindings', 'PNDT_F.RxGiven', 'PNDT_F.PNDTNo', 'PNDT_F.PNDTYNo',
    'Pt_Reg.UId', 'Pt_Reg.DOB', 'Pt_Reg.Address', 'Pt_Reg.Aadhar', 'Pt_Reg.email',
];

function schemaWithout(...drop: string[]): RisSchema {
    const all = [...RIS_CORE_COLUMNS, ...OPTIONAL_COLUMNS].filter((c) => !drop.includes(c));
    return new Set(all.map((c) => c.toLowerCase()));
}

test('full schema: nothing missing, no NULL placeholders', () => {
    const { sql, missing } = buildRisQuery(schemaWithout());
    assert.deepEqual(missing, []);
    assert.ok(!sql.includes('NULL AS'), 'no column should be replaced by NULL');
});

test('missing optional columns: poll still builds, they come back as NULL and are reported', () => {
    const { sql, missing } = buildRisQuery(schemaWithout('Pt_Reg.DOB', 'Pt_Reg.Aadhar', 'PNDT_F.PNDTYNo', 'Pt_Reg.email'));
    assert.deepEqual(missing.sort(), ['PNDT_F.PNDTYNo', 'Pt_Reg.Aadhar', 'Pt_Reg.DOB', 'Pt_Reg.email'].sort());
    assert.ok(sql.includes('NULL AS DOB'));
    assert.ok(sql.includes('NULL AS Aadhar'));
    assert.ok(sql.includes('NULL AS PNDTYNo'));
    assert.ok(!sql.includes('pr.DOB'), 'must not reference a missing column');
});

test('email falls back to tblPt_Details when that copy has it', () => {
    const schema = new Set([...schemaWithout('Pt_Reg.email')]);
    schema.add(schemaKey('tblPt_Details', 'email'));
    const { sql, missing } = buildRisQuery(schema);
    assert.ok(sql.includes('ptd.email AS Email'));
    assert.ok(!missing.includes('tblPt_Details.email'));
});

test('missing core column: throws with the column name', () => {
    assert.throws(
        () => buildRisQuery(schemaWithout('Dept.Investigation')),
        /missing required column\(s\): Dept\.Investigation/,
    );
});

test('a missing join table shows up as missing core columns', () => {
    const schema = new Set([...schemaWithout('RefDr.Pt_RegNo', 'RefDr.RefDr', 'RefDr.Category')]);
    assert.throws(() => buildRisQuery(schema), /RefDr\.Pt_RegNo/);
});
