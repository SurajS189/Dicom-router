# Labmat Integration — Knowledge Transfer (KT) Doc

**Purpose:** A file-by-file record of everything built/changed for the Labmat integration, so you (or a reviewer) can come back later and understand *what* changed, *where*, and *why*. Pair this with:
- `docs/labmat-integration-api.md` — the external API spec (+ internal Appendix A)
- `docs/labmat-handoff-context.md` — the narrative context / current-state handoff

---

## TL;DR

We added a new **order source** to the Spark Router: Labmat POSTs `POST /v1/labmat/orders` (port **3600**, `X-API-Key` auth). The order is validated, queued, and fanned out into the **existing** order pipeline (`WorklistService.createAndStoreServiceRequest`), creating **1 patient + 1 visit + N worklists** in the RIS. All new code lives in `router-manager/labmat-manager/`; it reuses the router's existing queue, HTTP/auth, and validation infrastructure. One **backend** bug fix (separate repo) was required for it to work end-to-end.

---

## Request flow (how the files connect)

```
Labmat
  │  POST /v1/labmat/orders   (X-API-Key)
  ▼
server.ts ──► routes/index.ts ──► api-key.middleware.ts   (auth; 401 if bad)
                     │
                     ▼
              routes/labmat.route.ts ──► controller/labmat-order.controller.ts
                     │                        │  validator/labmat-order.validator.ts  (ajv → 400 LMxxx)
                     │                        │  → LabmatOrderQueue.enqueue(order)     (200 "received")
                     ▼
              worker/labmat-order-queue.ts   handle():
                     │  mapper/labmat-to-model.util.ts   → ServiceRequestModel[] (one per study)
                     │  for each study →
                     ▼
              WorklistService.createAndStoreServiceRequest()   [EXISTING - reused]
                     │  → WorklistClient.createPatientVisitStudy()  → cloud backend
                     ▼
              Backend createPatientVisitStudy()  → patient + visit + worklist + exam-visit (one trx)
```

---

## NEW files

All under `router-manager/` unless noted.

| File | Purpose | Notes |
|---|---|---|
| `models-manager/labmat-order.model.ts` | TypeScript types for the incoming order payload (`LabmatOrder`, `LabmatPatient`, `LabmatVisit`, `LabmatStudy`, `LabmatRelative`, `LabmatReferral`, `LabmatInsurance`). | Types only — mirrors the spec, gives compile-time safety. |
| `labmat-manager/server.ts` | Express app on `LABMAT_PORT` (3600). Mounts routes at `/v1/labmat`. Has the error handler (registered **after** routes). | `startLabmatServer()` is called from `index.ts`. |
| `labmat-manager/routes/index.ts` | Applies the API-key auth middleware, then mounts the order route. | The single auth gate for all Labmat routes. |
| `labmat-manager/routes/labmat.route.ts` | `POST /orders` → calls the controller, sends `{statusCode, body}`. | Full path: `/v1/labmat/orders`. |
| `labmat-manager/controller/labmat-order.controller.ts` | `createLabmatOrder()` — validate → enqueue → return spec envelope (`200 received` / `400` / `500`). Thin orchestrator. | Wraps everything in try/catch to always return the spec's `500` envelope. |
| `labmat-manager/middleware/api-key.middleware.ts` | `labmatApiKeyAuth` — SHA-256 hash of `X-API-Key`, constant-time compare vs `config.LABMAT_API_KEY_HASH`. | Never stores/logs the raw key. 401 `LM401` on mismatch. |
| `labmat-manager/validator/labmat-order.validator.ts` | `validateLabmatOrder()` — runs **ajv** against the schema, maps the first ajv error → the `LM4xx` error catalog. | Uses `ajv` to match the router's FHIR validation convention. `mapAjvError()` translates keyword+path → LM code. |
| `labmat-manager/validator/labmat-order.schema.json` | **JSON Schema** = single source of truth for required fields, enums (sex/modality), patterns (UID, non-blank), `minItems`. | Imported via `resolveJsonModule`. Edit *this* to change validation rules. |
| `labmat-manager/mapper/labmat-to-model.util.ts` | `mapLabmatOrderToServiceRequests()` — maps a Labmat order → `ServiceRequestModel[]`, **one per study**, sharing patient+visit. | The fan-out (Option B). Has `TODO(Gap-1)` markers for fields with no backend home. |
| `labmat-manager/worker/labmat-order-queue.ts` | `LabmatOrderQueue` extends `PersistentQueue` (SQLite-backed, crash-safe, `CONCURRENCY=1`). `handle()` maps + loops studies sequentially. | Reuses the same durable-queue infra as FHIR/HL7. |
| `labmat-manager/dev/labmat-dev.ts` | **DEV-ONLY** harness: boots just DB + queue + Labmat server for isolated testing. Not imported by the app. | Should be excluded from the production build. Contains a circular-import workaround (see Gotchas). |

---

## MODIFIED files

| File | Change | Why |
|---|---|---|
| `utilities/constant.ts` | Added `CONSTANT.LABMAT` block (port, paths, `SOURCE`, `API_KEY_HEADER`, `RESPONSE`, `ERRORS` catalog). Added `STATUS_CODE.UNAUTHORIZED`. | Central config + error catalog. (Allowed sex/modality/UID rules intentionally live in the schema, not here.) |
| `configuration-manager/environment.ts` | Added `LABMAT_PORT`, `LABMAT_API_KEY_HASH` (default + load). | Router config plumbing. |
| `models-manager/environment-config.model.ts` | Added `LABMAT_PORT?`, `LABMAT_API_KEY_HASH?` types. | Type for the config. |
| `models-manager/patient.model.ts` | Added `occupation`, `company`, `healthComplaint`, `emergencyContactName`, `emerContactRelationship`. | Fields the backend patient schema already accepts; used by the mapper. Router-only, no backend change. |
| `models-manager/visit.model.ts` | Added `referringType`, `markUrgent`. | Same — backend visit schema already accepts these. |
| `models-manager/index.ts` | Export the Labmat order types. | Barrel export. |
| `index.ts` (repo root) | Import `startLabmatServer` + `LabmatOrderQueue`; init the queue in `InitializingDB`; add `LABMAT_PORT` to the already-running port check; start the server in `startAllServers`. | Wires Labmat into the router bootstrap. |

---

## BACKEND change (separate repo: `ixc-worklist-function`)

**File:** `dicom/modules/dicom/controller.js` → `createPatientVisitStudy` (~lines 606–667)

**Change:** Removed a stray `'*'` argument from **two** service calls:
```js
// BEFORE (buggy):
PatientService.create({...}, '*', trx);
RisBillingService.createExamVisit({...}, '*', trx);
// AFTER (fixed):
PatientService.create({...}, trx);
RisBillingService.createExamVisit({...}, trx);
```

**Why:** Those services are `(data, trx = null)`. The extra `'*'` landed in the `trx` slot → `transacting('*')` ran the patient + exam-visit inserts **outside** the real transaction. The visit (created inside the uncommitted transaction) was then invisible to the exam-visit insert → **FK violation** (`tb_patient_visit_exam_visit_id_foreign`). This only surfaced with Labmat because Labmat creates patient+visit+study in **one** call (HL7/FHIR register patient/visit in separate, already-committed messages). The fix also stops the patient row from being orphaned on rollback.

> ⚠️ This lives in a **different git repo** — commit it there and flag it to whoever owns `worklist-function`. Layer 2 depends on it.

---

## Runtime config (NOT in the repo)

File: `~/.spark-dicom-router/config.json` (hidden, home dir — the app reads this at startup)
```json
{
  "LABMAT_API_KEY_HASH": "<sha256 hex of the API key>",
  "SERVER_API_URL": "http://localhost:5005/local/dicom",
  "SERVER_API_USERNAME": "<PACS user>",
  "SERVER_API_PASSWORD": "<PACS password>"
}
```
- Generate the hash: `node -e "console.log(require('crypto').createHash('sha256').update('YOUR_KEY').digest('hex'))"`
- The API key `test-key-123` was used for testing (its hash is in the config).

---

## How to run & test

**Isolated harness (recommended for the Labmat endpoint):**
```bash
cd ixc-dicom-router-app
npm install                                              # first time only
npx tsx router-manager/labmat-manager/dev/labmat-dev.ts  # logs print here; wait for "listening on port 3600"
```

**Test:** `POST http://localhost:3600/v1/labmat/orders`, header `X-API-Key: test-key-123`, JSON body with `patient{patientId,patientName,patientPhoneNumber}`, `visit{visitId}`, `studies[{studyDescription,procedureModality,accessionNumber,studyInstanceUID}]`.

Verified responses: `200 received`; `401 LM401` (bad key); `400 LM400/422/423/424/425` (validation). Layer 2 (real records) verified: 1 patient + 1 visit + 2 worklists; study #2 reuses patient/visit.

**Inspect created records (router local mirror):**
```bash
sqlite3 ~/.spark-dicom-router/local-db/innovxcare_router_local.sqlite \
  "SELECT * FROM patient; SELECT * FROM visit; SELECT * FROM worklist;"
```

---

## Key design decisions (and why)

| Decision | Rationale |
|---|---|
| Reuse `createAndStoreServiceRequest` (don't build a new pipeline) | Labmat is just another *source*, like HL7/FHIR. Dedup, backend call, and local persistence are already solved. |
| Fan-out = one queue item per order, loop studies in `handle()` (Option B) | Explicit sequential processing; correctness doesn't depend on the queue's concurrency setting. |
| Validate with **ajv** (+ schema file) | Matches the router's existing FHIR validation convention; declarative and scalable. |
| API key stored as a **SHA-256 hash**, constant-time compare | Never store the raw secret; avoid timing attacks. |
| Tag `source = "LABMAT"` on the worklist | Distinguishes Labmat orders downstream (and enables a billing-exclusion filter if ever needed). |
| Extra patient/visit fields added to router models (not backend) | The backend schema already accepts them; router-only change keeps the backend untouched. |

---

## Known gaps / follow-ups

- **OG-1 idempotency:** patient/visit dedup is router-local; a backend rollback/reset can desync the router (ghost ids). Clean fix = server-side upsert.
- **OG-2 report callback (Endpoint B):** pushing finished reports back to Labmat — **not built**.
- **OG-3 dead-letter/alerting:** a `200 received` that later exhausts retries vanishes silently.
- **OG-4 TLS/topology:** endpoint serves plain HTTP on 3600; spec wants HTTPS. Confirm Labmat is LAN-local.
- **Gap-1 fields:** insurance, relationship, relative phone/email, occupation, prescription text, PNDT status have no backend home (dropped or need schema).
- **Build hygiene:** exclude `labmat-manager/dev/**` from the production build (`tsconfig` `exclude`).
- **Tests:** no unit tests for the validator/mapper yet (they're pure functions — easy targets).

---

## Gotchas

- **Circular import:** the `utilities` barrel → `axios-instance` → `auth-interceptor` → `api-manager` → `orthanc-client` → (reads `CONSTANT` mid-init) crashes under some import orders. `labmat-dev.ts` works around it by importing `../../api-manager` first. Real fix: clients should import `CONSTANT` from `utilities/constant` directly, not the barrel.
- **Token type:** the router sends `data.accessToken` as the Bearer (`auth-client.ts:48`). If login succeeds but `/study` calls 401, switch to `data.idToken`.
- **Backend Cognito:** login failures with `ResourceNotFoundException: User pool client … does not exist` are a **backend `.env`** Cognito client-id/region issue, not router code.

---

## Git

- Router work: branch **`feat/labmat-integration`** in `ixc-dicom-router-app`.
- Backend fix: in **`ixc-worklist-function`** (separate repo) — commit there.
