# CLAUDE.md
 
This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.
 
# Project: Spark DICOM Router (`ixc-dicom-router-app`)
 
An **on-prem, packaged Node.js integration service** that bridges hospital systems
(HL7 / FHIR / a legacy RIS SQL Server) and imaging modalities to the **SPARK cloud
backend** (separate repo, `ixc-worklist-function`) and to Orthanc PACS / S3. It runs
as a standalone binary on a machine inside the hospital intranet. Two flows:
**order-in** (ingest orders → SPARK worklist) and **report-out** (pull signed reports
from S3 → deliver to HL7/FHIR/DICOM, and — in progress — write back to the RIS).
 
## Stack
- **Frontend:** none in this repo — it is a headless service. The imaging UI
  (OHIF desktop) and the cloud API are separate repositories.
- **Backend:** Node.js (`>=18`) + Express 5. TS is run directly with `tsx` (no build
  step needed for dev).
- **Language:** TypeScript, **strict mode: yes** (`tsconfig.json` `strict: true`),
  `module: CommonJS`, no path aliases.
- **Databases:** local **SQLite** (via Knex) for the router's own state + persistent
  queues; talks over the network to the SPARK backend's **Postgres** and to a legacy
  **MSSQL** RIS (`mssql` driver).
- **Package manager:** npm.
 
## Commands
Run these instead of guessing:
- Install deps: `npm install`
- Dev server (watch): `npm run dev`  (nodemon + tsx, watches `router-manager/**`, entry `index.ts`)
- Start (no watch): `npm start`
- Build: `npm run build`  (`npm install && tsc -p tsconfig.json`)
- Lint: `npm run lint`  · autofix: `npm run lint-fix`
- Typecheck: `npx tsc --noEmit -p tsconfig.json`  (no dedicated script)
- Format: `npx prettier --write .`  (config in `.prettierrc`; no script)
- Migrations (Knex CLI, knexfile `knex-file.ts`):
  - new: `npm run create:migration <name>`  → scaffolds in `assets/migrations`
  - apply: `npm run migrate`  · rollback: `npm run rollback`
- Package binaries: `npm run pkg:mac` / `npm run pkg:win` / `npm run pkg:all-with-health-checker`
 
**Tests: none configured.** There is no test runner (no `test` script; `test/hl7/client.js`
is a manual client, not a suite). Do not assume `npm test` exists.
 
**Rule:** after any non-trivial change, run **lint + typecheck** before considering the
task done. Migrations run **automatically on boot** (`initDb()` → `knex.migrate.latest`),
so `npm run dev` applies pending migrations; the CLI commands are for authoring/rollback.
 
## Architecture
Entry `index.ts` → `bootstrap()`: (1) abort if FHIR/HL7/Orthanc ports are already in
use (this is how a second instance no-ops), (2) `initDb()` + `.initialize()` on every
persistent queue + start the trasher/cleanup, (3) start the **FHIR, HL7, and Orthanc**
servers. Config is read from **`~/.spark-dicom-router/config.json`** into `ENVIRONMENT`
(`configuration-manager/environment.ts`, falling back to `CONSTANT`). Local SQLite lives
at `~/.spark-dicom-router/local-db/*.sqlite`.
 
**Persistent-queue pattern (`db-manager/utilities/persistent-queue.ts`) — the reliability
backbone.** A `PQueue` backed by the SQLite `tb_message_queue` table: `enqueue` inserts
`status=0`; `handle()` failure → `incrementRetry` (row **stays** `status=0`), then the item
is **re-queued in-process** after `attempt * QUEUE.RETRY_BACKOFF_MS` until
`QUEUE.RETRY_COUNT` attempts are spent; `initialize()` at boot **replays all `status=0` rows**
with `retry_count < RETRY_COUNT`. → A poisoned payload logs its error **at every startup,
before any API call** — that's a stuck queue row, not the current run. Once attempts are
exhausted the row is neither retried nor replayed; it is dropped by the trasher after
`QUEUE_RETENTION_DAYS`.
 
**Order-in pipeline:** every source maps to `ServiceRequestModel { patient, visit, worklist }`
and calls the single funnel `WorklistService.createAndStoreServiceRequest`
(`db-manager/services/worklist-service.ts`). Patient/visit are deduped by **external id in
local SQLite** (`getByExternalId`); the backend then dedups the worklist on
**`router_id + study_uuid`**, so `studyUUID` must be unique per study. Sources: HL7
(`hl7-manager/hl7-2x-manager/`), FHIR (`hl7-manager/fhir-manager/`), Labmat
(`labmat-manager/`), RADIO/RIS (`radio/`).
 
**Report-out pipeline:** `reports-manager/workers/retrieve-reports.worker.ts` → time-watermark
fetch → `reportProcessingQueue` → **routed by the `source` field** via
`findSourceAndDestinationsById` (source `UNIQUE_SOURCE_ID` → `FORWARD_IDS` → destinations);
each processor (HL7/FHIR/DCM) acts only on its destination TYPE. Report bytes come from S3 via
`ReportClient.getDownloadUrlsByVersion` → `attachmentsAsBinary`.
 
**Module map (`router-manager/`):** `configuration-manager` (config→ENVIRONMENT) ·
`db-manager` (knex/SQLite, migrations, repositories, services, queue base) · `api-manager`
(HTTP clients to SPARK backend + S3) · `models-manager` (shared TS models) · `hl7-manager`
(HL7 v2.6 + FHIR r4 servers) · `orthanc-manager` (Orthanc lifecycle, MWL, stable-series→S3) ·
`reports-manager` (report retrieval/processing) · `radio` (RIS MSSQL polling — see
`router-manager/radio/RADIO_INTEGRATION.md`) · `labmat-manager` · `utilities`.
 
> **External backend gotcha:** the cloud backend is a separate repo, `ixc-worklist-function`.
> **Two checkouts exist** — the one running on `:5005` is `Projects/ixc-worklist-function`
> (NOT `Projects/Dicom/ixc-worklist-function`). Verify via stack-trace paths before editing it.
 
## Conventions
- **Formatting (Prettier):** single quotes, **4-space indent**, `printWidth: 200`.
- **Naming:** camelCase for variables/functions, PascalCase for types.
- **Imports:** relative paths, no aliases.
- **Error handling:** throw; **queue `handle()` methods must re-throw** so the persistent
  queue increments retry and the row is replayed — swallowing an error silently drops the message.
- Deterministic `studyInstanceUID` from a key: `2.25.${BigInt('0x'+md5).toString()}`.
- Gender is normalized to `male|female|other` before the backend (`formatGenderForAPI`).
  Backend `Joi.string()` does **not** coerce numbers → send `String(...)` for string fields;
  `Joi.number()` fields do accept numeric strings.
- Integration design docs live beside the code as `*_INTEGRATION.md` (e.g.
  `radio/RADIO_INTEGRATION.md`) and in `docs/`.
 
## Testing
No framework is configured. Before writing automated tests, a framework choice
(Jest/Vitest) must be made and added — flag this rather than assuming one exists. Until
then, validate changes with **lint + typecheck** and by running the relevant flow
(`npm run dev`) against a configured `~/.spark-dicom-router/config.json`.
 
## Do NOT
- Do not edit build output: `/dist`, `/build`, `/dist-bundle`, `/dist-bundle-health-checker`.
- Do not edit **already-applied migrations** in `assets/migrations` — add a new migration instead.
- Do not add new dependencies without flagging it first.
- Do not edit the SPARK backend without confirming **which checkout is running** (see gotcha above).
- Do not commit local runtime data or secrets — config, SQLite, and logs live under
  `~/.spark-dicom-router/`, outside the repo.
 
## Git / PR workflow
- Branch naming: `feat/<x>` / `fix/<x>` (currently on `feat/radio`).
- Commits: conventional-style where possible (`feat: …`, `fix: …`).
- Before a PR: run **lint + typecheck** (there is no test suite to run yet) and confirm
  `npm run dev` boots. PR description should say what changed **and why**.
- `lint-staged` is configured (`eslint` on staged `*.js`) but no active husky hook is
  installed — don't rely on a pre-commit gate; run lint yourself.
 
## Subagents
No custom project subagents are configured (`.claude/agents/` does not exist in this repo).
Use the built-in agents (e.g. `Explore` for broad code search, `Plan` for design) as needed.
If custom agents (code-reviewer, test-writer, docs-writer, etc.) get added under
`.claude/agents/`, document and delegate to them here.
 