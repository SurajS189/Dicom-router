# Labmat Integration — Full Context Handoff

**Purpose:** Complete context for the Labmat → Spark Router integration so any engineer or AI can continue the work. Read top-to-bottom.

**Status (as of this handoff):** Layer 1 (the Labmat HTTP endpoint) is **built and verified**. Layer 2 (records actually created in the RIS) is **blocked by a confirmed backend transaction bug** — a two-line fix is identified but not yet applied.

---

## 1. Goal

Integrate **Labmat** (an external lab system) so it can submit patient + visit + study orders that create a **patient, visit, and worklist** in our RIS, visible in the OHIF viewer. Labmat POSTs orders to the on-prem **Spark Router**; the router forwards them into the existing order pipeline. Later, finished reports should be pushed back to Labmat (Endpoint B — not built yet).

Public spec: `ixc-dicom-router-app/docs/labmat-integration-api.md` (v1.2, includes internal Appendix A).

---

## 2. The four repos (topology)

| Repo | Role | Runtime |
|---|---|---|
| **ixc-dicom-router-app** | The on-prem **Spark Router** (Node + local SQLite). Ingests orders (HL7, FHIR, and now **Labmat**), serves DICOM MWL to modalities, receives images via Orthanc → S3. **This is where all Labmat code lives.** | Local, `tsx`/`pkg` binary |
| **ixc-worklist-function** | The **Spark cloud backend**. Its `dicom/` module is the API the router calls (`SERVER_API_URL` = `http://localhost:5005/local/dicom`). Writes to Postgres (`spark` schema). Auth via AWS Cognito. **Contains the blocking bug (Section 8).** | Cloud / local, Postgres |
| **ixc-ris-pacs-svc** | Backend for the OHIF viewer + RIS modules (incl. billing UI). Not directly in the Labmat write path. | Cloud |
| **ixc-desktop-ohif-app** | OHIF / Spark viewer UI (radiologist frontend). | Desktop |

**Constraint:** the OHIF client and both backends were treated as **frozen / in production**. The blocking bug (Section 8) forces a two-line **backend** exception.

---

## 3. The existing order → worklist pipeline (Labmat reuses this)

All order sources converge on one router method and one backend endpoint:

```
ingest → map to ServiceRequestModel { patient, visit, worklist }
       → persistent SQLite queue (PersistentQueue, CONCURRENCY=1)
       → WorklistService.createAndStoreServiceRequest()   [router]
            - dedups patient/visit by external id in the router's LOCAL SQLite
            - POST {SERVER_API_URL}/study/patient/visit-study   [WorklistClient.createPatientVisitStudy]
       → backend createPatientVisitStudy()   [worklist-function]
            - creates patient → visit → worklist(study) → exam-visit mapping in ONE transaction
            - scoped to org/site from the router's auth token
       → returns cloud (innovxcare) ids; router stores external-id → cloud-id mapping locally
```

Key router files:
- `router-manager/db-manager/services/worklist-service.ts` — `createAndStoreServiceRequest` (the shared core)
- `router-manager/api-manager/worklist-client.ts` — `createPatientVisitStudy` (HTTP call)
- `router-manager/api-manager/auth-client.ts` + `router-manager/utilities/auth-interceptor.ts` — auth (Bearer token on every call)

Backend endpoint: `ixc-worklist-function/dicom/modules/dicom/controller.js` → `createPatientVisitStudy` (~line 587).

---

## 4. Data model & the three identifiers

Hierarchy: **Patient** (a person, created once) → **Visit** (one appointment) → **Study/Worklist** (one imaging exam; many per visit). One Labmat order = 1 patient + 1 visit + N studies.

| Labmat field | Maps to (worklist) | Meaning |
|---|---|---|
| `studyId` | `studyNumber` | human label, informational |
| `accessionNumber` | `ascensionNumber` | the **order** key — report correlation + billing |
| `studyInstanceUID` | `studyUUID` | globally unique fingerprint of the **image set** — backend dedup key |

**F1 finding:** the MWL sent to the modality uses a router-generated Study Instance UID (`map-json-to-dicom-json.util.ts`, tag `0020000D`), **not** Labmat's `studyInstanceUID`. So Labmat's UID is a dedup/correlation token in our system, not the UID images are stored under. Correlate reports by `accessionNumber`.

---

## 5. What we BUILT (Layer 1) — all in `router-manager/labmat-manager/`

New endpoint: **`POST /v1/labmat/orders`** on port **3600**, `X-API-Key` auth.

| File | Role |
|---|---|
| `models-manager/labmat-order.model.ts` | TypeScript types for the incoming order payload |
| `labmat-manager/validator/labmat-order.schema.json` | **ajv** JSON Schema (required fields, enums, patterns, minItems) |
| `labmat-manager/validator/labmat-order.validator.ts` | ajv validation + maps ajv errors → LM error catalog (`LM400/422/423/424/425`) |
| `labmat-manager/mapper/labmat-to-model.util.ts` | Maps Labmat order → `ServiceRequestModel[]` — **one per study**, shared patient/visit |
| `labmat-manager/worker/labmat-order-queue.ts` | `LabmatOrderQueue` (persistent, sequential); `handle()` loops studies calling `createAndStoreServiceRequest` (**Option B** fan-out) |
| `labmat-manager/controller/labmat-order.controller.ts` | validate → enqueue → return spec envelope (`200 received` / `400` / `500`) |
| `labmat-manager/middleware/api-key.middleware.ts` | SHA-256 hash + constant-time compare of `X-API-Key` vs `config.LABMAT_API_KEY_HASH` |
| `labmat-manager/routes/labmat.route.ts` + `routes/index.ts` | `POST /orders`, gated by the API-key middleware |
| `labmat-manager/server.ts` | Express app on `LABMAT_PORT` (3600); mounts at `/v1/labmat` |
| `labmat-manager/dev/labmat-dev.ts` | **Dev-only** harness to boot just DB + queue + Labmat server (see Section 7) |

Supporting changes:
- `router-manager/utilities/constant.ts` → `CONSTANT.LABMAT` block (port, paths, source `"LABMAT"`, API_KEY_HEADER, `RESPONSE`, `ERRORS` catalog). Note: `ALLOWED_SEX`/`ALLOWED_MODALITIES`/`STUDY_UID_PATTERN` are now redundant (the ajv schema owns those rules) but left as reference.
- `router-manager/configuration-manager/environment.ts` + `models-manager/environment-config.model.ts` → `LABMAT_PORT`, `LABMAT_API_KEY_HASH`.
- `router-manager/models-manager/patient.model.ts` / `visit.model.ts` → added fields the backend already accepts (occupation, company, healthComplaint, emergencyContactName, emerContactRelationship; referringType, markUrgent).
- `index.ts` → imports `startLabmatServer` + `LabmatOrderQueue`, adds them to bootstrap (queue init, port check, server start).

Validation uses **ajv** to match the router's convention (the FHIR side uses ajv via `fhir-manager/.../ajv.setup.ts`). We chose ajv over the original hand-rolled validator for codebase consistency.

---

## 6. Git

- Work is on branch **`feat/labmat-integration`** (created off `feat/CS-Portal-Installation`) in `ixc-dicom-router-app`.
- Changes were **staged but the commit was declined** by the user — so they may be uncommitted or committed later; check `git status`.

---

## 7. How to run & test (dev harness)

**Runtime config file (NOT in the repo — hidden in home dir):**
`~/.spark-dicom-router/config.json`
```json
{
  "LABMAT_API_KEY_HASH": "625faa3fbbc3d2bd9d6ee7678d04cc5339cb33dc68d9b58451853d60046e226a",
  "SERVER_API_URL": "http://localhost:5005/local/dicom",
  "SERVER_API_USERNAME": "<PACS user>",
  "SERVER_API_PASSWORD": "<PACS password>"
}
```
The hash above = SHA-256 of the test API key **`test-key-123`** (use that as `X-API-Key`).

**Start the harness (isolated — boots only DB + queue + Labmat server):**
```bash
cd ixc-dicom-router-app
npm install                                              # first time
npx tsx router-manager/labmat-manager/dev/labmat-dev.ts  # logs print here
```
Wait for `Labmat Server listening on port 3600`.

**Two harness gotchas (already handled in `labmat-dev.ts`):**
1. **Circular import:** the `utilities` barrel → `axios-instance` → `auth-interceptor` → `api-manager` → `orthanc-client` → (reads `CONSTANT` mid-init) crashes if imported in the wrong order. `labmat-dev.ts` imports `../../api-manager` **first** to force `CONSTANT`/utilities to fully initialize. (Real tech-debt worth fixing: have clients import `CONSTANT` directly from `utilities/constant`, not the barrel.)
2. **unhandledRejection:** the queue re-throws on backend errors; `labmat-dev.ts` adds `process.on('unhandledRejection'/'uncaughtException')` guards so the harness stays alive.

**Postman / curl test (Layer 1):**
```
POST http://localhost:3600/v1/labmat/orders
Headers: Content-Type: application/json ; X-API-Key: test-key-123
Body: { patient{patientId,patientName,patientPhoneNumber}, visit{visitId}, studies[ {studyDescription,procedureModality,accessionNumber,studyInstanceUID}, ... ] }
```
Verified responses: `200 {status:received,...}`; `401 LM401` (bad key); `400 LM400/422/423/424/425` (validation). All confirmed working.

---

## 8. ⛔ CURRENT BLOCKER — backend transaction bug (confirmed)

**Symptom (in the worklist-function backend logs) when a NEW visit is created:**
```
insert into "spark"."tb_patient_visit_exam" (...) violates foreign key constraint
"tb_patient_visit_exam_visit_id_foreign"
detail: Key (visit_id)=(...) is not present in table "tb_visit_record". (code 23503)
```

**Root cause (in `ixc-worklist-function/dicom/modules/dicom/controller.js`, `createPatientVisitStudy`, ~lines 606–667):**
All backend service methods have signature `(data, trx = null)` — 2 args:
- `PatientService.create(data, trx)`
- `PatientVisitService.create(data, trx)`
- `WorklistService.upsert(data, trx)`
- `RisBillingService.createExamVisit(data, trx)`

But the controller calls **two** of them with an extra `'*'`:
- Step 1 (patient): `PatientService.create({...}, '*', trx)`  ← 3 args
- Step 4 (exam-visit): `RisBillingService.createExamVisit({...}, '*', trx)`  ← 3 args

The `'*'` lands in the `trx` parameter, so `query.transacting('*')` runs those inserts **outside the real transaction**. Meanwhile the **visit** (step 2, called correctly with `(data, trx)`) is created **inside** the transaction and is still **uncommitted**. So the exam-visit insert (running outside the transaction) **cannot see the visit** → foreign-key violation.

**Why HL7/FHIR don't hit it but Labmat does:**
All three flows use the same buggy endpoint. HL7 (`ADT^A04` patient, `ADT^A01` visit, then `ORM^O01` order) and FHIR (`Patient`, `Encounter`, then `Bundle`/`ServiceRequest`) register the **patient and visit in separate earlier messages that commit first**. So when the order arrives, the visit already exists (committed) and the out-of-transaction exam-visit insert finds it. **Labmat sends patient+visit+studies in ONE call**, so the visit is created fresh in the same uncommitted transaction as the exam-visit link — the only scenario that exposes the bug.

**Secondary bug from the same slip:** step 1's patient insert also runs outside the transaction → a new patient is committed immediately and left **orphaned** if the request later rolls back (feeds OG-1 desync).

**THE FIX (two lines, backend):** remove the stray `'*'` so the real `trx` is passed:
```js
// step 1 (patient)
patientResult = await PatientService.create({ ...patientData, id: crypto.randomUUID(), org_id: orgId }, trx);
// step 4 (exam-visit)
await RisBillingService.createExamVisit({ id: crypto.randomUUID(), worklist_id: studyResult?.[0]?.id, visit_id: visitId }, trx);
```
Safe: makes patient + exam-visit atomic with visit/study; does not affect the existing "visit already exists" path. **This is a backend (frozen) change — needs sign-off from whoever owns `worklist-function`.**

---

## 9. Auth journey (resolved along the way)

- Router logs in via `auth-client.ts` → `POST {SERVER_API_URL}/auth/token` (username/password) → backend forwards to **AWS Cognito** (`ap-south-1`) → returns token → attached as `Bearer` on every `/study` call by `auth-interceptor.ts`.
- Early failures: `Failed to attach auth token` = login failing (empty creds, then wrong creds).
- Then: `ResourceNotFoundException: User pool client <id> does not exist` = **backend** Cognito **client-id/region misconfig** in the worklist-function `.env` (`ENVIRONMENT_PACS_COGNITO_USER_POOL_CLIENT_ID` / `ENVIRONMENT_PACS_COGNITO_AUTH_URL`) — a backend env issue, not router code.
- After correct creds/config, auth succeeds and we reach the backend transaction bug (Section 8) — i.e., **auth is no longer the blocker**.
- **Token-type note:** router sends `data.accessToken` (`auth-client.ts:48`). If `/auth/token` succeeds but `/study` calls 401, switch to `data.idToken`.

---

## 10. Decisions locked (gaps)

- **Fields with no backend home** (insurance, extra referral fields, relative.email, prescription text, PNDT status): extend schema at the correct level (visit/worklist), or drop for v1. Mapper has `TODO(Gap-1)` markers.
- **Org/site routing:** site 1—* router, router *—1 site → Labmat orders inherit the router's single org/site. Confirmed model: Labmat is expected to be **on-site (LAN-local)** to the router.
- **API key:** stored in `config.json` as a SHA-256 hash; constant-time compare.
- **Report callback (Endpoint B):** deferred; assume later POST to Labmat with `{ presignedUrl, id }`.
- **Validation:** ajv + LM error catalog (done).
- **Fan-out:** Option B (one queue item per order, loop studies inside `handle()`).
- **Billing:** **Labmat = never billed.** Ingestion path is already billing-free (`createExamVisit` writes a mapping row with no `exam_cost_id`/`bill_id`; billed exams only come from the RIS billing UI). Tagging `source='LABMAT'` enables an optional downstream exclusion filter.

## 11. Open gaps (OG)

| # | Gap | Priority |
|---|---|---|
| OG-1 | **Idempotency split-brain** — patient/visit dedup is router-local; a backend rollback/reset strands the router with ghost ids → duplicate/dangling records. **Seen live** during testing. Clean fix = server-side upsert (backend). | 🔴 High |
| OG-2 | Report callback / Endpoint B (router → Labmat webhook, presigned PDF, HMAC, retry) — **built**, requires `config.json` wiring (see `docs/labmat-integration-api.md` §A.5) | 🟠 |
| OG-3 | Dead-letter + alerting — a `200 received` that later exhausts retries vanishes silently; consider a status endpoint | 🟠 |
| OG-4 | Topology + TLS — confirm on-site vs central; endpoint currently serves plain HTTP on 3600 while spec requires HTTPS | 🟡 |
| OG-5 | `studyInstanceUID` ≠ PACS UID (F1) — communicated in the spec; correlate by accessionNumber | 🟢 |
| OG-7 | Billing exclusion filter (`WHERE source != 'LABMAT'`) if a billing pending-list exists | 🟢 |
| Tech-debt | Circular-import fragility in the `utilities` barrel (see Section 7) | 🟢 |

---

## 12. Immediate next steps

1. **Apply the two-line backend fix** (Section 8) in `worklist-function` and restart it → unblocks Layer 2.
2. Reset the router's local SQLite to clear ghost mappings from testing: stop harness, `rm ~/.spark-dicom-router/local-db/innovxcare_router_local.sqlite*`, restart.
3. POST a fresh 2-study order → confirm in logs `Labmat Queue: completed` and verify **1 patient + 1 visit + 2 worklists** in the RIS/OHIF (tagged `source=LABMAT`).
4. If `/study` 401s, switch `accessToken` → `idToken` in `auth-client.ts:48`.
5. Then tackle OG-1 (idempotency) and OG-2 (report callback).

---

## 13. Visual flow reference

An interactive flow/status page was generated summarizing stages 1–13 (built / reused / needs-config / to-build). Regenerate from this doc if needed.
