# RADIO / RIS → SPARK Integration

Reference doc for the RADIO integration: polling a legacy Radiology Information
System (RIS, Microsoft SQL Server) into the SPARK worklist pipeline, and pushing
generated reports back onto the RIS device.

> Companion to [[labmat-integration]]. Code lives under `router-manager/radio/`.

---

## 1. Overview

- **Ingest (order-in):** the router polls the legacy RIS SQL Server and pushes each
  investigation into the SAME pipeline as Labmat/HL7/FHIR
  (`WorklistService.createAndStoreServiceRequest`). Source tag = `RADIO`.
- **Report-out:** once a report is signed in the cloud, the router fetches the PDF
  from S3, writes it to a folder on the RIS device, and flags the RIS DB row.
- Driver: `mssql`. Poller: `radio-polling.ts`. Mapper: `radio-mapper.util.ts`.
  DB access: `radio-client.ts`.

---

## 2. RIS schema (legacy, reverse-engineered, `dbo`)

Table names are misleading; relationships are manual (few FK constraints).

| Table | Real purpose | Key columns |
|---|---|---|
| `tblPt_Details` | one row per **visit** (the "worklist" table) | `Pt_RegNo`, `Pt_Name`, `Pt_Sex`, `Pt_Age`, `TelNo`, `email`, `Pt_Rep_Date`, `Acc_No` |
| `tblPt_Invest` | one row per **investigation** in a visit | `Pt_RegNo`, `Invest_No`, `Type_of_Invest`, `Report_Status`, `Validate_Status` |
| `Dept` | **investigation master** (NOT a department table) | `Dept_No`, `Investigation`, `Amount` |
| `RefDr` | visit → referring doctor id(s) | `Pt_RegNo`, `RefDr`, `Category` |
| `Addresses` | **doctor/referrer master** | `Entry_No`, `FP` (name), `Address`, `CentreName` |
| `Pt_Reg` / `Pt_Link` | patient master + link table | **empty in test data — unused** |

**Joins:**
```
tblPt_Invest.Pt_RegNo   = tblPt_Details.Pt_RegNo
Dept.Dept_No            = tblPt_Invest.Type_of_Invest
RefDr.Pt_RegNo          = tblPt_Details.Pt_RegNo
Addresses.Entry_No      = RefDr.RefDr
```
RefDr/Addresses, PNDT_F, and Pt_Reg(via Pt_Link) are pulled with
`OUTER APPLY (SELECT TOP 1 …)` to avoid a cartesian row explosion (a visit has many
studies AND many referring doctors). The grain is `Details × Invest × Dept` =
**one recordset row per investigation (study)**.

---

## 3. Identity model (the important part)

| Concept | RIS column | Notes |
|---|---|---|
| Visit id | `Pt_RegNo` | timestamp-based (e.g. `20260224095551`) → also used as watermark |
| Patient id | `Pt_RegNo` | **per-visit** — true patient master (`Pt_Reg.UId`) is empty, so every visit looks like a new patient |
| Study line item | `Invest_No` | a line number, but **NOT unique within a visit** — live data shows a visit with two rows both `Invest_No=1` (a study can be multi-type). Do NOT key on this. |
| Investigation type | `Type_of_Invest` (= `Dept.Dept_No`) | *which* investigation (e.g. Color Doppler). **Unique within a visit** in live data → this is the study distinguisher |
| Modality | — | no column; **derived** from `Dept.Investigation` text |
| Anatomy | — | no column; **derived** from `Dept.Investigation` text |
| Accession | `Acc_No` | dummy `0` in test data → fallback to study key |

### Unique study key = `Pt_RegNo + Type_of_Invest` (verified against live Radio DB, 2026-07-28)
`Acc_No` is 0 → useless. **Verified on the live `Radio` MSSQL:**
- `GROUP BY Pt_RegNo, Invest_No HAVING COUNT(*)>1` → returns a duplicate → `Invest_No` is
  **NOT unique** within a visit.
- `GROUP BY Pt_RegNo, Type_of_Invest HAVING COUNT(*)>1` → **zero rows** → unique.

So **`Pt_RegNo + Type_of_Invest` is the study key.** Build `studyUUID` and `externalId`
from it. In the query it's aliased `Invest_No AS StudyId`, `Type_of_Invest AS DeptNo`.
Mapper: `studyKey = ${VisitId}-${DeptNo}`.

---

## 4. Ingest flow (order-in)

```
radio-polling.ts (setInterval, poll every ~40s)
  → queryRisStudies(lastSeen)                 // WHERE Pt_RegNo > @lastSeen (watermark)
  → for each row (sequential await):
      mapRisRow(row)                           // → ServiceRequestModel {patient, visit, worklist}
      WorklistService.createAndStoreServiceRequest(...)
```

### Dedup — one worklist per study, patient/visit shared (VERIFIED)
`createAndStoreServiceRequest` (`db-manager/services/worklist-service.ts`):
- **patient** deduped by `getByExternalId(Pt_RegNo)` → created once
- **visit** deduped by `getByExternalId(Pt_RegNo)` → created once
- **worklist** always created, keyed by `externalId = studyKey`

Backend `createPatientVisitStudy` → `WorklistService.upsert`
(`ixc-common-svc/.../worklist-service.js`) dedups on **`router_id + study_uuid`**
(controller passes a fresh `randomUUID` as `id`, so the effective key is `study_uuid`).

**Result for CT + MRI in one visit → 1 patient, 1 visit, 2 worklists**, because the
two studies have different `Type_of_Invest` → different `studyUUID` → two INSERTs.

> **PROVEN IN LIVE DATA (2026-08-20).** A real visit produced 2 worklists (CT + XR) whose
> `study_number` is `1` for **BOTH** — i.e. `Invest_No` repeats within a visit. They stayed
> separate only because the key is `Pt_RegNo + Type_of_Invest`. Had the key been
> `Invest_No`, both would have produced the same `study_uuid`, the second would have
> OVERWRITTEN the first, and a study would have been silently lost.
> (An earlier revision of this doc argued the opposite — that claim was wrong.)

---

## 5. Field mapping (RIS → SPARK)

Legend: ✅ mapped · 🟡 data present, add 1 mapper line · 🟠 add router-model slot then map · 🔴 no home in SPARK

| SPARK field | RIS source | Status |
|---|---|---|
| Patient Name | `Pt_Name` | ✅ |
| Patient ID | `Pt_RegNo` | ✅ |
| Age / Sex | `Pt_Age` / `Pt_Sex` | ✅ |
| Address | `Pt_Address` (not sent: SPARK jsonb rejects string, see radio-mapper) | ⛔ |
| Phone / Email | `TelNo` / `email` | ✅ |
| DOB | `reg.DOB` | 🟡 (empty until Pt_Reg linked) |
| Visit ID | `Pt_RegNo` | ✅ |
| Study Date | `Pt_Rep_Date` | ✅ |
| Study/Procedure ID | `Invest_No` | ✅ |
| Study Description | `Dept.Investigation` | ✅ |
| Modality | derived from Investigation | ✅ (vendor-confirm map) |
| Anatomy | derived from Investigation | 🟡 (currently raw name — clean up) |
| Accession | `Acc_No` (fallback → studyKey) | ✅ |
| StudyInstanceUID | derived from studyKey | ✅ |
| Referring Dr / Addr / Inst | `Addresses.FP / Address / CentreName` | ✅ |
| Relative Name | `PNDT_F.Fa_Hus_Name` | 🟠 `emergencyContactName` |
| Company | `tblPt_Details.Accu` (verify) | 🟠 `company` |
| Patient History | `PNDT_F.USGFindings` | 🟠 `healthComplaint` |
| Occupation / Relative phone | not selected | 🟠 add to SQL first |
| Relative email, Referral type, Referring phone/email, Insurance, Prescription, Stat, PNDT | — | 🔴 no SPARK field (backend schema work / RisBilling) |

---

## 6. Report-out flow (report back to RIS)

The report-retrieval pipeline already exists:
```
retrieve-reports.worker.ts (interval)
  → ReportService.fetchReports()            // time watermark, GET /study/reports
  → reportProcessingQueue.enqueue(report)
  → ReportProcessingQueue.handle(report)
      → findSourceAndDestinationsById(report.source)   // ROUTES by source
      → processHL7 / processFHIR / processDCM  (+ NEW: processRISSftpReport)
```

### Source routing — how RADIO vs Labmat is decided
The **`source` field is the only discriminator.** Stamped at ingest (`'RADIO'`,
`'Labmat'`), it rides back on the report and
`findSourceAndDestinationsById(source)` matches it to a configured source's
`UNIQUE_SOURCE_ID` → its `FORWARD_IDS` → destinations. Each processor acts only on
destinations of its own TYPE. **Requirement:** the `source` string must exactly
equal a configured `UNIQUE_SOURCE_ID`, or the report is dropped ("No source found").

⚠️ In practice this means the RADIO source's **`UNIQUE_SOURCE_ID` must be the literal
string `RADIO`** — the mapper hardcodes `source: 'RADIO'`. Name it `radio_source_1` and
ingest still works perfectly while report write-back silently never happens. The poller
logs a warning at startup when it sees a `TYPE: 'RADIO'` source whose id is anything
else, but nothing enforces it.

### Polling and the watermark (as implemented)
`Pt_RegNo` is a `yyyyMMddHHmmss` registration number, used as the watermark and
**persisted** in local SQLite (`worklists_interval`, key `radio-ris`), so a restart
resumes instead of re-scanning the RIS from the beginning.

Two rules that are easy to get wrong:

- **The watermark only advances past a visit once every study in it is pushed.** One row
  is one study, and a visit's rows share one `Pt_RegNo`. Committing a row's `Pt_RegNo`
  mid-visit and then failing would move the watermark past the siblings that never got
  pushed — `WHERE Pt_RegNo > @lastSeen` excludes the whole visit next poll and those
  studies are gone for good.
- **Every poll re-queries `RADIO_WINDOW_SLACK_MINUTES` behind the watermark** (default
  120). `Pt_RegNo` only moves forward, so a study added to an already-passed visit would
  otherwise be invisible forever. Re-fetching costs nothing: patient/visit dedup on
  `external_id` and the backend's `router_id + study_uuid` upsert make it idempotent.
  This is the mitigation for open question #3 below, not an answer to it — a study added
  more than the slack window later is still missed.

### The S3 fetch (already built — reuse)
```ts
const version = payload.reports[0].versions[0];
const urls    = await ReportClient.getDownloadUrlsByVersion(version.id); // signed S3 URLs
const pdf     = await attachmentsAsBinary(urls.pdfLocation, urls.pdfDownloadUrl);
// pdf.binary → Buffer.from(pdf.binary)
```
(pattern from `orthanc-manager/dicom-sender/send-dicom.ts:55-70`)

### The write-back — key = `Pt_RegNo + Type_of_Invest`, recovered from the router-local map
```sql
UPDATE dbo.tblPt_Invest SET Report_Status = 1     -- Report_Status is a bit
WHERE Pt_RegNo = @ptRegNo AND Type_of_Invest = @typeOfInvest
```
The keys are **NOT in the report payload**: `payload.studyNumber` = `Invest_No`
(non-unique) and `payload.patientId` = the **cloud UUID** (not `Pt_RegNo`, verified).
Recover them from the **router-local `tb_worklist`**:
```ts
const local = await WorklistRepository.getByInnovxcareId(report.id); // report.id = backend worklist UUID
const [ptRegNo, typeOfInvest] = local.external_id.split('-');        // external_id = `Pt_RegNo-Type_of_Invest`
```

### Transport: **SFTP** (decided — supersedes the local/SMB file write)
Reports are pushed to the RIS device over **SFTP**, not written to a local or
SMB-mounted path. Rationale: SMB needs an OS-level mount per site (config that lives
outside the app and silently breaks); SFTP is app-level, works identically for
co-located and split-box sites, and encrypts patient reports in transit.
**Plain FTP is rejected** — it sends credentials and PHI in clear text, and its
passive port range is a firewall burden.

`RIS_SFTP` is the transport when the router and the RIS are on different machines.
`RIS_FILE` (`OUTPUT_DIR`) writes straight to a local folder for a router installed on
the RIS machine itself, with the same file-first-then-flag contract.

**Windows SFTP account (verified 2026-10-15):** use a dedicated LOCAL user (e.g.
`risupload`) with Modify on the `Radio` folder (`(OI)(CI)M`, so future month folders are
covered). The doctor's login on the test laptop is Azure AD (`azuread\…`), and Windows
OpenSSH key login for Azure AD accounts does not work.

### Remote path
Reports are dropped into the **existing Radio install's own reports folder** (no new
directory is created), e.g. `C:\Shree International\Radio\Aug2026`.

```
${REMOTE_DIR}/${Pt_RegNo}i${In_View}.pdf     ← e.g. …/Reports_Oct2026_PDFs/20261023105231i1919.pdf
```
**Verified 2026-10-23 on Radio's OWN reports at the SERVER site** (5 files, each matching
the study's `tblPt_Invest.In_View`): Radio finds a report only by this exact name. The
earlier `<Pt_RegNo>-i-<Type_of_Invest>.pdf` landed fine and flipped the flag, but the
Radio UI never showed it. `In_View` is the view/test id (1919 = "MRI Brain with
Venography"), looked up at delivery by `getInView()` since external_id only carries
`Pt_RegNo-Type_of_Invest`. That site's folder is `D:\Shree International\Radio\Reports_Oct2026_PDFs`
→ `OUTPUT_DIR: "D:/Shree International/Radio/Reports_{MMMYYYY}_PDFs"`.

**An existing file is never overwritten** — the doctor may have reported the study in Radio
itself (seen at that site: Radio's report at 13:51, Spark's at 17:54). Known limit: a Spark
amendment of a report the router already delivered is skipped too.

### ⚠️ THE MONTH-ROTATION TRAP
The Radio reports folder is **month-stamped and rotates**: the site was on
`…\Reports_Jul2026` in July and `C:\Shree International\Radio\Aug2026` in August.
**A hardcoded `REMOTE_DIR` will silently go stale on the 1st of every month** — uploads
keep succeeding into a folder Radio no longer reads, and the failure is invisible
(files land, flag flips, nobody sees the report).

**Implemented:** put `{MMMYYYY}` in `REMOTE_DIR` / `OUTPUT_DIR`, e.g.
`C:/Shree International/Radio/{MMMYYYY}` → `…/Radio/OCT2026` (`resolveMonthDir` in
`radio-sftp-processing.service.ts`; self-check `radio/dev/month-dir-check.ts`). The live
site folder is `OCT2026`; Windows paths are case-insensitive, so this also matches a
folder Radio creates as `Oct2026`. A missing month folder is created on first delivery.
A dir without the token is used unchanged.

**Still to confirm with the vendor: WHICH month.** The router uses the DELIVERY month. If a
study performed in July is reported in August, does its PDF belong in `JUL2026` (study
date) or `AUG2026` (report date)? The older `…\Reports_Jul2026` sample also used a
different pattern — confirm the current one is `MMMYYYY` at every site.

**Path contains SPACES** (`Shree International`) → quote it everywhere: PowerShell,
`icacls`, sftp remote paths. Spaces are also a known pain for `ChrootDirectory`, which is
a further reason to defer chroot until basic SFTP works.

### ⚠️ THE ORDERING RULE (unchanged, and it still has to be atomic)
**Land the file FIRST, set the flag SECOND.** The flag is the RIS's only
"report exists" signal; flagging before the file lands advertises a missing report.
Worst case with correct order = a file on disk not yet flagged (harmless, self-heals).

**Atomicity over SFTP:** upload to `<name>.pdf.tmp`, then issue a **remote rename** to
the final name — remote rename is atomic on the target filesystem, so the RIS can never
observe a half-transferred PDF. Do NOT stream directly to the final filename.

**The DB flag is unaffected by the transport change.** `markReportGenerated()` goes over
the MSSQL connection, which is independent of how the file travels. It still needs the
`UPDATE` grant on `tblPt_Invest` (currently DENIED for the `poller` login — verified
2026-08-20: `The UPDATE permission was denied on the object 'tblPt_Invest'`).

---

## 7. Implementation checklist (report-out)

**A. Preconditions on the RIS/Windows device (gate everything)**
1. **SFTP server running** on the RIS box — Windows OpenSSH Server (built-in optional
   feature) is the default choice. Not installed by default.
2. **Dedicated service account** for the router, scoped to the reports directory only.
3. **Port 22 open** inbound on the Windows firewall (SFTP only — no passive range, unlike FTP).
4. **Write permission** on `REMOTE_DIR` for that account, with room for `.tmp` files.
5. **Host key** decided: pin the server's key fingerprint, or explicitly accept on first connect.
6. **`UPDATE` grant on `tblPt_Invest`** for the poller login (currently DENIED).
7. Confirm `tblPt_Invest.Report_Status` is the report-generated flag (aliased
   `StatStatus` in the read query — ambiguous) and its type (`bit`).
8. Decide format to drop: PDF only, or PDF + HTML.

**B. Config**
9. Add destination TYPE `RIS_SFTP` carrying `HOST`/`PORT`/`USERNAME`/
   (`PASSWORD` | `PRIVATE_KEY_PATH`)/`REMOTE_DIR`.
10. Add a source with `UNIQUE_SOURCE_ID = 'RADIO'` forwarding to that dest id.
11. Add `RIS_SFTP: string[]` to `ExpectedTargets` in `report-send-checker.util.ts`.

**C–E. Code**
12. **New dependency required** — no ftp/sftp/ssh library is declared today.
    `ssh2-sftp-client` is the candidate. Must be flagged (CLAUDE.md rule) AND verified
    to bundle into the `pkg` binary (native/ESM deps are the risk).
13. `markReportGenerated(ptRegNo, typeOfInvest)` — unchanged, over the mssql pool.
14. `sftpUpload(dest, remotePath, bytes)` — connect → `mkdir -p` remote → put to
    `<name>.tmp` → **remote rename** → close. Must close the handle in a `finally`.
15. Path builder `${REMOTE_DIR}/${Pt_RegNo}i${In_View}.pdf` (flat, see §6).
16. `processRISSftpReport(payload, source, destinations)` (sibling of processHL7/FHIR/DCM):
    fetch (§6 S3 reuse) → sftpUpload (file first) → markReportGenerated (flag second) →
    return `{ sentTo: [...] }`.

**F. Wire in**
17. Call it in `retrieve-reports.queue.ts handle()`; include in `expectedTargets` /
    `isFullyDelivered`. On failure `throw` → queue retries (flag stays false → self-heals).

**G. Test**
18. Connectivity first: `sftp user@host` by hand from the router box before any code.
19. One study: file at right remote path + `Report_Status` flips.
20. CT+MRI: two files (`…/<Pt_RegNo>i<In_View-1>.pdf`, `…/<Pt_RegNo>i<In_View-2>.pdf`), two rows flagged.
21. Kill between upload and flag → next cycle re-flags, no dup/partial file.
22. Drop the network mid-upload → confirm only a `.tmp` is left, never a partial `.pdf`.

---

## 8. Open questions (vendor / senior)

> **PARKED — do not ask piecemeal.** Collect answers to everything below and raise them
> with the vendor in ONE batch once the SFTP + write-back work is complete. Add to this
> list as new unknowns surface.

**P0 — blocks correctness**
0. **Is there a real PATIENT master?** `Pt_Reg` and `Pt_Link` are **EMPTY** in the live DB
   (verified 2026-08-20: 0 rows each, 14 visits). Because of that the mapper sets
   `patient.id = visit.id = Pt_RegNo`, so **every visit mints a NEW patient** —
   14 visits → 14 patients in SPARK. The "one patient, many visits (V1/V2/V3)" model is
   therefore NOT satisfied for RADIO. Ask: do `Pt_Reg`/`Pt_Link` get populated in
   production, and is `Pt_Reg.UId` the stable person-level id to key on? If they are never
   populated, we need a vendor-sanctioned patient identifier — deriving one from
   name+phone is a patient-safety risk (two people can collide) and must not be done
   unilaterally.
0b. **Does the RIS still read `Report_Status`** to know a report exists, or (now that
   delivery is SFTP into a watched folder) does it discover reports from the filesystem?
   Decides whether the DB flag write is still required at all.
0c. **Month-rotating reports folder** (see §6): what is the exact naming rule? Observed
   `…\Reports_Jul2026` (July) and `C:\Shree International\Radio\Aug2026` (August) —
   two different patterns, so it is not safely derivable today. Who creates next month's
   folder, and does it exist before the 1st? And for a cross-month report (July study,
   August sign-off) does the PDF go in the STUDY-date folder or the REPORT-date folder?
0d. **Folder layout inside the month dir:** RESOLVED (verified on Radio's own files 2026-10-23) — FLAT, named
   `<Pt_RegNo>i<In_View>.pdf` (the earlier `-i-<Type_of_Invest>` was wrong).
0e. **Word file:** RESOLVED (2026-10-24, Radiology.exe + live test) — "View Report" opens
   `Reports_<Mon><YYYY>\<Pt_RegNo>i<In_View>.doc` in Word and never reads the `_PDFs` copy; when
   the .doc is missing it fails with Word error 5174 or offers a blank template. Set `WORD_DIR`
   on the destination: the router fetches the version's `.docx` (backend `docxDownloadUrl`) and
   saves it under that `.doc` name. Text-from-PDF conversion was tried and Radio showed it blank.

---

### For the BACKEND / SPARK team (not the RIS vendor)

**B1. There is NO "report is final" gate on report delivery.** `WorklistService.getReports`
(`ixc-common-svc/database/services/worklist-service.js` ~L284-312) filters ONLY on
`report_versions.updated_at` BETWEEN from/to AND `router.username`. There is no condition
on `tb_worklist.status`, `tb_report.status`, or anything else.
Today drafts happen not to leak **only because** the UI's draft-save calls `PUT /save`
(no version row) while finalize calls `createVersion` (version + PDF), and the query
INNER JOINs `report_versions`. That is incidental, not enforced. Evidence it is leaky:
worklist **"Mrs Dummy Dummy"** is `status=notStarted` yet already has a version WITH a
PDF — it is eligible for delivery right now. And `createVersion` itself contains
`status === COMPLETED ? 'completed' : 'inProgress'`, i.e. it explicitly supports being
called for a DRAFT, which would create a deliverable PDF on an unfinished report.
**Ask: should `getReports` filter `tb_worklist.status = 'completed'`, and should that
status be added to the payload so the router can re-check before writing to the RIS?**
(Once a PDF is on the RIS and `Report_Status=1` is set, clinicians can see it — there is
no undo.)

**B2. `tb_report.dispatch_status` is a DEAD column.** Nothing in the backend ever writes
it (grepped whole repo); every row sits at `false`. Is it intended as the
released-for-distribution flag, or should it be dropped? Do not build a gate on it as-is.

**B3. `pdf_location` vs `files_location` schema migration.** Newly generated versions
populate `location` + `files_location` jsonb (`{pdf, pdfWithoutBg, docx, rtf, bin, json}`)
and leave `pdf_location`/`pdf_location_without_bg` NULL. `getDownloadUrlsByVersion`
(`dicom/modules/dicom/controller.js`) read only `pdf_location` → returned a null download
URL for every new version, silently breaking report delivery for **RADIO, HL7, FHIR and
DCM alike**. Patched locally to fall back to `location + files_location.pdf ??
files_location.pdfWithoutBg`. **Ask: is `pdf_location` being retired (then this fix is
right), or is a backfill step broken (then fix that instead)?**

**B4. Which PDF variant should reach the RIS** — `pdf` (with letterhead) or
`pdfWithoutBg`? Current fallback prefers `pdf` and uses `pdfWithoutBg` only when absent.
Reports observed so far have `letter_head_id = NULL` and produce only `-no-bg.pdf`.

**B5. Report-version PDF availability is not guaranteed.** Report `21676c06` has versions
1-5 where several have no PDF at all. The router now tries versions newest-first and falls
through until one resolves. **Ask: can a version legitimately exist with no PDF, or does
that indicate a failed generation that should be retried/cleaned up?**

**B6. 15-day hard cap on report fetch.** `queryReportSchema` enforces
`from > now - 15 days` (`dicom/modules/dicom/validator.js:103`). If a router is offline
longer than 15 days, those reports become permanently unfetchable. Intended?

**B7. Duplicate-delivery prevention.** The ticket requires it; nothing implements it.
`transfer_status` (`N/A` / `TRANSFERED` / `FAILED`) exists and looks like the natural
guard, but `getReports` does not filter on it, so a delivered report is re-sent on every
poll within the window. **Ask: should `getReports` exclude `transfer_status='TRANSFERED'`?**

**B8. `tb_worklist.status` is never reset when a NEW study arrives for an existing
worklist row** — relevant only if RADIO re-pushes; flagged for completeness.

---

**P1 — schema / semantics**
1. Confirm `Type_of_Invest → Dept.Dept_No` FK and that `Dept` is the investigation master.
2. Where do Modality / Anatomy officially live? (currently derived, ~70% confidence)
3. "Ready to push" rule — every study, or only when `Report_Status` / `Validate_Status`
   is finalized? (add `Validate_Status` to the query if so)
4. Does the RIS EDIT records after creation? → decides watermark-only vs
   watermark + hash change-detection.
5. `Report_Status` semantics + type (for the write-back).
6. Which 🔴 fields to persist (needs backend schema work) vs drop for v1;
   Insurance likely belongs to `RisBillingService`, not the worklist.

---

## 9. Backend notes (the RUNNING copy)

- **Two checkouts exist.** The backend running on :5005 is
  `Projects/ixc-worklist-function` (NOT `Projects/Dicom/ixc-worklist-function`).
  Apply backend fixes there.
- Fixed: `createPatientVisitStudy` read `req.routerInfo` (never populated) →
  `router_id=''` → `invalid input syntax for type uuid ""` 500 (blocked BOTH Labmat
  & RADIO). Now: `getRouterInfo({ username: req.userInfo.username })`.
  **Precondition:** a `spark.tb_router` row must exist for the token's username.
- Latent: `WorklistService.upsert` UPDATE branch omits `.transacting(trx)`.
  Leftover debug `console.log`s in `createPatientVisitStudy`.
