# Labmat ↔ Spark Router — Integration API Specification

**Version:** 1.2
**Audience:** Labmat integration engineers (Sections 1–6) + Spark internal engineering (Appendix A)
**Transport:** HTTPS only (TLS required)

---

## 1. Overview

This document defines the integration between **Labmat** and the **Spark Router**.

There are two interactions:

| # | Direction | Purpose | Initiated by |
|---|-----------|---------|--------------|
| A | Labmat → Router | Submit a patient + visit + one or more studies (orders) | Labmat |
| B | Router → Labmat | Deliver the finished report (PDF) when it is ready | Router (webhook) |

- **(A)** is a synchronous HTTPS `POST`. Labmat sends the order; the Router accepts it and forwards it to the Spark cloud.
- **(B)** is asynchronous. Reports are produced later (after the study is read). When a report is ready, the Router calls a **webhook URL that Labmat registers with Spark during onboarding** and delivers a time-limited download link to the PDF.

---

## 2. Authentication

- All requests **must** use **HTTPS** (TLS). Plain HTTP is rejected.
- Labmat authenticates using an **API key** issued by the Spark team.
- Send the key on **every request** in the header:

```
X-API-Key: <your-api-key>
```

- The key is a long random secret. Store it securely (secrets manager / vault). It can be rotated by the Spark team on request.
- Requests with a missing or invalid key receive `401 Unauthorized`.

> The Router stores only a hash of the key; the key is compared using a constant-time check.

---

## 3. Endpoint A — Submit Order (Labmat → Router)

### Request

```
POST https://<router-host>/v1/labmat/orders
X-API-Key: <your-api-key>
Content-Type: application/json
```

### Body

```jsonc
{
  "patient": {
    "patientId":          "PAT-100001",                       // MANDATORY  string, max 48 (unique patient id)
    "patientName":        "John Doe",                         // MANDATORY  string, max 48
    "patientAge":         "35Y",                              // string, max 16
    "patientSex":         "Male",                             // Male | Female | Other
    "patientDob":         "1991-05-15",                       // ISO 8601 date
    "patientAddress":     "123 Main Street, Bangalore, KA",   // string, max 128
    "patientPhoneNumber": "9876543210",                       // MANDATORY  numeric string
    "patientEmail":       "john.doe@example.com",             // email
    "occupation":         "Software Engineer",                // string
    "companyName":        "ABC Technologies Pvt Ltd",         // string
    "historyText":        "Patient has history of hypertension." // string
  },

  "relative": {
    "name":         "Jane Doe",                 // string
    "relationship": "Wife",                     // alpha
    "phoneNumber":  "9876543211",               // numeric string
    "email":        "jane.doe@example.com"      // email
  },

  "referral": {
    "referralType":             "Doctor",                       // Doctor | Genetic Counselling Center | Other
    "referringName":            "Dr. Rajesh Kumar",            // string
    "referringPhone":           "9876543212",                  // numeric string
    "referringEmail":           "rajesh.kumar@hospital.com",   // email
    "referringInstitutionName": "ABC Multispeciality Hospital",// string
    "referringAddress":         "MG Road, Bangalore, KA"       // string
  },

  "insurance": {
    "companyName":  "Star Health Insurance",    // string
    "policyNumber": "POL-12345678",             // string
    "validFrom":    "2026-01-01",               // ISO 8601 date
    "validTo":      "2026-12-31"                // ISO 8601 date
  },

  "visit": {
    "visitId":               "VIS-100001",              // MANDATORY  string (unique per visit)
    "prescriptionOrderText": "MRI Brain with Contrast"  // string
  },

  "studies": [                                          // one object per study; at least 1 required
    {
      "studyDate":        "2026-07-05",                 // REQUIRED for worklist  ISO 8601 date-time
      "studyId":          "STUDY-10001",                // string
      "studyDescription": "MRI Brain with Contrast",    // MANDATORY (worklist)  string
      "procedureModality":"MR",                         // MANDATORY (worklist)  MR|CT|PT|US|MG|XR|DX
      "procedureAnatomy": "Brain",                      // string
      "accessionNumber":  "ACC-10001",                  // MANDATORY  unique per study — report correlation key
      "statStatus":       false,                        // boolean (urgent flag)
      "pndtStatus":       false,                         // boolean
      "studyInstanceUID": "1.2.840.113619.2.55.3.604688433.123.1599123456.789", // MANDATORY unique (digits + ".")
      "institutionName":  "ABC Diagnostic Center"       // string
    },
    {
      "studyDate":        "2026-07-05",
      "studyId":          "STUDY-10002",
      "studyDescription": "CT Abdomen",
      "procedureModality":"CT",
      "procedureAnatomy": "Abdomen",
      "accessionNumber":  "ACC-10002",
      "statStatus":       true,
      "pndtStatus":       false,
      "studyInstanceUID": "1.2.840.113619.2.55.3.604688433.123.1599123456.790",
      "institutionName":  "ABC Diagnostic Center"
    }
  ]
}
```

### Field reference

| # | Field (JSON path) | Required | Type | Format / Allowed values |
|---|---|---|---|---|
| 1 | `patient.patientName` | **Mandatory** | String | alphanumeric + special, max 48 |
| 2 | `patient.patientId` | **Mandatory** | String | alphanumeric + special, max 48 |
| 3 | `patient.patientAge` | Optional | String | max 16 |
| 4 | `patient.patientSex` | Optional | Category | Male, Female, Other |
| 5 | `patient.patientAddress` | Optional | String | max 128 |
| 6 | `patient.patientDob` | Optional | Date | ISO 8601 |
| 7 | `patient.patientPhoneNumber` | **Mandatory** | String | numeric |
| 8 | `patient.patientEmail` | Optional | String | email |
| 9 | `relative.name` | Optional | String | |
| 10 | `relative.relationship` | Optional | String | alpha |
| 11 | `relative.phoneNumber` | Optional | String | numeric |
| 12 | `relative.email` | Optional | String | email |
| 13 | `patient.occupation` | Optional | String | alphanumeric |
| 14 | `patient.companyName` | Optional | String | |
| 15 | `referral.referralType` | Optional | Category | Doctor, Genetic Counselling Center, Other |
| 16 | `referral.referringName` | Optional | String | |
| 17 | `referral.referringPhone` | Optional | String | numeric |
| 18 | `referral.referringEmail` | Optional | String | email |
| 19 | `referral.referringInstitutionName` | Optional | String | |
| 20 | `referral.referringAddress` | Optional | String | |
| 21 | `insurance.companyName` | Optional | String | |
| 22 | `insurance.policyNumber` | Optional | String | |
| 23 | `insurance.validFrom` | Optional | Date | ISO 8601 |
| 24 | `insurance.validTo` | Optional | Date | ISO 8601 |
| 25 | `patient.historyText` | Optional | String | |
| 26 | `visit.prescriptionOrderText` | Optional | String | |
| 27 | `visit.visitId` | **Mandatory** | String | |
| 28 | `studies[].studyDate` | Worklist | Date-time | ISO 8601 |
| 29 | `studies[].studyId` | Optional | String | |
| 30 | `studies[].studyDescription` | **Mandatory** (worklist) | String | |
| 31 | `studies[].procedureModality` | **Mandatory** (worklist) | Category | MR, CT, PT, US, MG, XR, DX |
| 32 | `studies[].procedureAnatomy` | Optional | String | |
| 33 | `studies[].accessionNumber` | **Mandatory** | String | unique per study |
| 34 | `studies[].statStatus` | Optional | Boolean | |
| 35 | `studies[].pndtStatus` | Optional | Boolean | |
| 36 | `studies[].studyInstanceUID` | **Mandatory** | String | digits + "." |
| 37 | `studies[].institutionName` | Optional | String | |

### Correlation & idempotency

- **`accessionNumber`** is the key used to correlate the returned report to the original study. It **must be unique per study**.
- **`studyInstanceUID`** **must be globally unique per study**. It is used for **de-duplication and correlation**. Note: the Spark PACS assigns its **own** internal Study Instance UID to the stored images, so **correlate returned reports by `accessionNumber`, not by this value**.
- An order is de-duplicated on `visit.visitId` + `studies[].accessionNumber`. Re-sending the same combination is safe (idempotent) and will not create duplicates.

### Responses

**200 OK** — accepted

```jsonc
{
  "status": "received",
  "patientId": "PAT-100001",
  "visitId": "VIS-100001",
  "accessionNumbers": ["ACC-10001", "ACC-10002"]
}
```

**400 Bad Request** — validation failed

```jsonc
{ "status": "error", "message": "Missing required field: studies[0].accessionNumber" }
```

**401 Unauthorized** — missing/invalid API key

```jsonc
{ "status": "error", "message": "Invalid API key" }
```

**500 Internal Server Error** — unexpected error; safe to retry

```jsonc
{ "status": "error", "message": "Internal error, please retry" }
```

---

## 4. Endpoint B — Report Callback (Router → Labmat)

When a report becomes ready, the Router sends a `POST` to the **webhook URL Labmat registered with Spark during onboarding** (see Section 5). The URL is not sent per request.

### Request (sent by the Router)

```
POST <registered-webhook-url>
Content-Type: application/json
X-Spark-Signature: <hmac-sha256 of the raw body>   // optional — for Labmat to verify authenticity
```

```jsonc
{
  "patientId":        "PAT-100001",
  "visitId":          "VIS-100001",
  "accessionNumber":  "ACC-10001",                  // matches the original study
  "studyInstanceUID": "1.2.840.113619.2.55.3.604688433.123.1599123456.789",
  "status":           "completed",
  "report": {
    "format":      "pdf",
    "downloadUrl": "https://<presigned-s3-url>",    // time-limited (expires); download promptly
    "generatedAt": "2026-07-06T14:05:00Z"
  }
}
```

### Response (expected from Labmat)

- Return **`200 OK`** once the notification is accepted.
- The Router treats any non-2xx (or timeout) as a failure and **retries with backoff**. Please make the webhook **idempotent** — the same `accessionNumber` may be delivered more than once.

### Notes for Labmat

- The `downloadUrl` is a **short-lived pre-signed link** — download the PDF promptly; do not store the URL long-term.
- Match the report to your order using **`accessionNumber`**.
- If provided, verify `X-Spark-Signature` (HMAC-SHA256 of the raw request body using the shared secret) to confirm the call is from the Spark Router.

---

## 5. Environment details (to be filled by Spark team)

| Item | Value |
|---|---|
| Router base URL | `https://<router-host>` |
| API key | issued separately, over a secure channel |
| Labmat report webhook URL | provided by Labmat at onboarding (where the Router POSTs reports) |
| Webhook shared secret (for `X-Spark-Signature`) | issued separately |
| Allowed source IPs (optional allowlist) | TBD |

---

## 6. Change log

| Version | Date | Change |
|---|---|---|
| 1.0 | 2026-07-06 | Initial specification |
| 1.1 | 2026-07-06 | Adopt Labmat field naming; `studies[]` array with per-study `studyDate`/`institutionName`; history under `patient`, prescription under `visit`; report webhook URL registered out-of-band instead of per-request |
| 1.2 | 2026-07-07 | Clarify `studyInstanceUID` correlation (report matched by `accessionNumber`); add Appendix A — internal design decisions & open gaps |

---

# Appendix A — Internal Design Decisions & Open Gaps

> **INTERNAL — not for external distribution to Labmat.** This appendix captures Spark-side implementation decisions and the open engineering gaps for the Labmat integration.

## A.1 System topology (where Labmat plugs in)

| Repo | Role |
|---|---|
| `ixc-dicom-router-app` | On-prem **Spark Router** (Node + SQLite). Ingests orders (HL7 / FHIR, + new Labmat adapter), serves DICOM MWL, receives images from Orthanc → S3. |
| `ixc-worklist-function` | **Spark cloud backend**. Its `dicom/` module is the API the router calls (`SERVER_API_URL=.../dicom`). |
| `ixc-ris-pacs-svc` | Backend for the OHIF viewer + RIS modules (incl. billing UI). |
| `ixc-desktop-ohif-app` | OHIF / Spark viewer UI. |

**Order → worklist flow (Labmat reuses this):** ingest → map to `ServiceRequestModel {patient, visit, worklist}` → persistent SQLite queue (`PersistentQueue`, `CONCURRENCY=1`) → `WorklistService.createAndStoreServiceRequest` (dedups patient/visit by external id in router-local SQLite) → `WorklistClient.createPatientVisitStudy` → cloud `POST /study/patient/visit-study` → backend `createPatientVisitStudy` creates patient → visit → worklist → exam-visit mapping in one transaction, scoped to the router's org/site.

**Hard constraint:** the OHIF client and both backends (`ixc-worklist-function`, `ixc-ris-pacs-svc`) are **FROZEN — in production use.** All Labmat logic must live in the router unless a freeze-exception is explicitly approved.

## A.2 Identifier reference

| Field | Maps to | Role |
|---|---|---|
| `studyId` | `worklist.studyNumber` | human label; informational |
| `accessionNumber` | `worklist.ascensionNumber` | **order key** — report correlation + billing |
| `studyInstanceUID` | `worklist.study_uuid` | global fingerprint of the image set — **backend dedup key** |

## A.3 Decisions locked

| Item | Decision |
|---|---|
| Dropped fields | Extend schema **at the correct level**: relative / occupation / company / history → **patient**; insurance / referral / prescription → **visit**; stat / pndt → **worklist**. Not all on `patients`. |
| Org/site routing | site 1—* router, router *—1 site → Labmat orders inherit the router's single org/site. |
| API key | Stored in `config.json`; router implements hash + constant-time compare auth middleware. |
| Validation | Normalize phone (10-digit) / age (`"35Y"`→int) to backend rules; mandatory-field validator with error codes in a constants file; gender supports male/female/other. |
| Modality | `MR\|CT\|PT\|US\|MG\|XR\|DX` accepted as-is. |
| `studies[]` fan-out | **Option B** — one queue item per order, loop studies inside `handle()`, sequential calls to `createAndStoreServiceRequest` (patient/visit created once, one worklist per study). |
| Billing | **Labmat = no billing, ever.** Ingestion path is already billing-free (exam-visit mapping carries no `exam_cost_id`/`bill_id`; billed exams only come from the RIS billing UI). Tag `source='LABMAT'` (router-side) to enable a downstream exclusion filter. |

## A.4 Open gaps

| # | Gap | Severity | Solved where | Status |
|---|---|---|---|---|
| OG-1 | **Idempotency split-brain** — crash between backend-commit and router local-save → **duplicate patient** on retry (patient dedup is router-local; study dedup is server-side). | 🔴 High (safety) | **Needs backend exception** — server-side upsert of patient by `(org_id, hospital_patient_id)` and visit by external id. Only item not fixable in the router. | Open — escalate |
| OG-2 | **Report callback / Endpoint B** — router → Labmat webhook, presigned PDF URL, optional HMAC, retry. | 🟠 Medium | Router-side build | **Built** — see A.5 below for the required `config.json` wiring |
| OG-3 | **Silent order loss** — Endpoint A returns `200 received`, then async; exhausted retries vanish with no signal to Labmat. | 🟠 Medium | Router-side: dead-letter + alerting; optional `GET` status endpoint | Open |
| OG-4 | **Topology** — direct Labmat → on-prem router (inbound HTTPS per site) vs Labmat → cloud → router-pull (reuses existing poll, needs a new cloud endpoint). | 🟡 Decision | Architecture / infra | Open |
| OG-5 | **`studyInstanceUID` ≠ PACS UID** — Labmat must correlate reports by `accessionNumber` (documented in §3). | 🟢 Low | Contract note to Labmat | Communicated |
| OG-6 | **HTTP fast idempotency** — short-circuit re-sent `visitId + accessionNumber` at ingest. | 🟢 Low | Router-side (minor) | Nice-to-have |
| OG-7 | **Billing guarantee filter** — `WHERE source != 'LABMAT'` on any billing "pending" list. | 🟢 Low | Backend (only if such a list exists) | Conditional |

**Bottom line:** OG-1 is the only hard blocker (requires a freeze exception). OG-3/6 are still open; OG-2 is built (this section); OG-4 is a decision; OG-5 is communicated; OG-7 is conditional.

## A.5 Report callback (OG-2) — router-side wiring

The code path is generic (`reports-manager/processors/vendor-api-processor/` +
`vendor-api-manager/vendors/labmat.vendor.ts`) and shares the same `VENDOR_API`
destination type ITDose uses — but unlike ITDose, Labmat is never polled, so it has no
`VendorApiSource` entry. Instead its destination carries its own connection settings
directly. Nothing is sent to Labmat until both a `LABMAT` source and a matching
`VENDOR_API` destination are added to the router's runtime `config.json`
(`~/.spark-dicom-router/config.json`, `CONFIGURATION_SERVICE.SOURCES`/`DESTINATIONS` —
**not** part of this repo):

```jsonc
{
  "CONFIGURATION_SERVICE": {
    "SOURCES": [
      {
        "UNIQUE_SOURCE_ID": "LABMAT",
        "TYPE": "LABMAT",
        "FORWARD_IDS": ["LABMAT-WEBHOOK"]
      }
    ],
    "DESTINATIONS": [
      {
        "DEST_ID": "LABMAT-WEBHOOK",
        "TYPE": "VENDOR_API",
        "VENDOR": "LABMAT",
        "UPLOAD_PATH": "/webhook/path/registered/by/labmat",
        "BASE_URL": "https://<labmat-webhook-host>",
        "AUTH": "none",
        "BODY_FORMAT": "json",
        "SIGNING_SECRET": "<shared secret issued at onboarding, optional>"
      }
    ]
  }
}
```

Notes:
- `UNIQUE_SOURCE_ID` must equal `CONSTANT.LABMAT.SOURCE` (`"LABMAT"`) — that's the tag
  stamped on every worklist row at ingest, and it's how report-out recovers this
  source/destination pair for a given report.
- `AUTH: "none"` is required — Labmat's Endpoint B contract (§4) has no bearer step, and
  there is no polled `VendorApiSource` to authenticate against. Leaving `AUTH` unset
  defaults to `"bearer"` and the router will throw a clear config error rather than
  silently failing.
- `BODY_FORMAT: "json"` matches the nested `{ report: { ... } }` shape in §4; ITDose's
  form-encoded upload is unaffected — it keeps its own `VendorApiSource`-derived
  connection.
- `SIGNING_SECRET` is optional. When set, every request carries an
  `X-Spark-Signature: <hmac-sha256 hex>` header computed over the exact JSON body sent,
  matching the "if provided, verify" language in §4.
