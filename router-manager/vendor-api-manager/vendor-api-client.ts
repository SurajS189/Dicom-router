/**
 * @file  vendor-api-client.ts
 * @description Generic REST client for third-party order sources.
 *
 * Vendor-neutral on purpose. Everything vendor-specific (base URL, credentials,
 * endpoint paths) comes from the `VendorApiSource` config, so adding a vendor needs
 * NO change here.
 *
 * Why not reuse `utilities/axios-instance`: that is a module-level singleton whose
 * baseURL is bound to the Spark backend and whose interceptor injects Spark's own
 * token. `api-manager/auth-client` is likewise a single-tenant token cache. Neither
 * can hold a second set of credentials, so this file keeps its own KEYED caches.
 */

import axios, { AxiosInstance } from 'axios';
import { VendorApiSource } from '../models-manager/configuration-service.model';
import { VendorApiEnvelope, VendorApiRow, VendorApiToken } from '../models-manager/vendor-api.model';
import { CONSTANT, loggerService, withRetry } from '../utilities';

/** One axios instance and one token per VENDOR key — keyed, never global. */
const clients = new Map<string, AxiosInstance>();
const tokens = new Map<string, VendorApiToken>();

function clientFor(source: VendorApiSource): AxiosInstance {
    const existing = clients.get(source.VENDOR);
    if (existing) return existing;

    const created = axios.create({
        baseURL: source.BASE_URL.replace(/\/+$/, ''),
        timeout: CONSTANT.VENDOR_API.API_TIMEOUT_MS,
        // Vendors return `status:false` with HTTP 200, and some return 4xx bodies we
        // want to log; treat only 5xx as transport failures.
        validateStatus: (s) => s < 500,
    });
    clients.set(source.VENDOR, created);
    return created;
}

/** Build a multipart body. Vendors seen so far all take form-data, not JSON. */
function toFormData(fields: Record<string, string | undefined>): FormData {
    const form = new FormData();
    for (const [key, value] of Object.entries(fields)) {
        if (value !== undefined && value !== null) form.append(key, value);
    }
    return form;
}

/**
 * Parse a vendor expiry string such as `7/23/2026 3:36:32 PM`.
 * Returns undefined when it cannot be parsed confidently — the caller then falls back
 * to the capped TTL, so an unparseable date is never fatal.
 */
export function parseVendorExpiry(raw: string | undefined): number | undefined {
    if (!raw) return undefined;
    const m = String(raw).trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2}):(\d{2})\s*(AM|PM)?$/i);
    if (!m) return undefined;
    const [, a, b, year, hh, mm, ss, ampm] = m;
    // Ambiguous M/D vs D/M: if the first part cannot be a month it must be the day.
    const first = Number(a);
    const second = Number(b);
    const month = first > 12 ? second : first;
    const day = first > 12 ? first : second;
    let hour = Number(hh);
    if (ampm) {
        const upper = ampm.toUpperCase();
        if (upper === 'PM' && hour < 12) hour += 12;
        if (upper === 'AM' && hour === 12) hour = 0;
    }
    const ms = new Date(Number(year), month - 1, day, hour, Number(mm), Number(ss)).getTime();
    return Number.isFinite(ms) ? ms : undefined;
}

/**
 * Pull the row array out of an envelope.
 *
 * The same vendor is inconsistent about casing — its login returns lowercase `data`
 * while its worklist returns capital `Data` — so accept either rather than trusting
 * one spelling.
 */
function envelopeRows<T>(envelope: VendorApiEnvelope<T> | undefined): T[] {
    if (Array.isArray(envelope?.Data)) return envelope.Data as T[];
    if (Array.isArray(envelope?.data)) return envelope.data as T[];
    return [];
}

/** Log in and cache the token for this vendor. */
async function login(source: VendorApiSource): Promise<string> {
    if (source.STATIC_TOKEN) {
        tokens.set(source.VENDOR, { token: source.STATIC_TOKEN, expiresAtMs: Number.MAX_SAFE_INTEGER });
        return source.STATIC_TOKEN;
    }
    if (!source.LOGIN_PATH) throw new Error(`[${source.VENDOR}] neither LOGIN_PATH nor STATIC_TOKEN is configured`);

    const body = toFormData({ username: source.USERNAME, password: source.PASSWORD, client: source.CLIENT });
    const response = await withRetry(async() => clientFor(source).post<VendorApiEnvelope<Record<string, string>>>(source.LOGIN_PATH as string, body), `${source.VENDOR}-login`);

    const envelope = response.data;
    const record = envelopeRows<Record<string, string>>(envelope)[0];
    const token = record?.Token ?? record?.token ?? record?.access_token;
    if (!token) throw new Error(`[${source.VENDOR}] login returned no token (status=${envelope?.status}, message=${envelope?.message ?? ''})`);

    // Trust the vendor's expiry only up to a cap, and refresh early. A mis-parsed or
    // absurdly distant expiry then costs at most one extra login, never a stale token.
    const parsed = parseVendorExpiry(record?.TokenExpiry ?? record?.tokenExpiry);
    const capped = Date.now() + CONSTANT.VENDOR_API.TOKEN_MAX_TTL_MS;
    const expiresAtMs = Math.min(parsed ?? capped, capped) - CONSTANT.VENDOR_API.TOKEN_EXPIRY_BUFFER_MS;

    tokens.set(source.VENDOR, { token, expiresAtMs });
    loggerService.info(`VENDOR-API [${source.VENDOR}]: login OK; token valid until ${new Date(expiresAtMs).toISOString()}${parsed ? '' : ' (vendor expiry unparsed — using capped TTL)'}`);
    return token;
}

async function getToken(source: VendorApiSource): Promise<string> {
    const cached = tokens.get(source.VENDOR);
    if (cached && Date.now() < cached.expiresAtMs) return cached.token;
    return login(source);
}

/** Drop a cached token so the next call re-authenticates. */
export function clearToken(vendor: string): void {
    tokens.delete(vendor);
}

/**
 * POST a form-data request with the vendor's bearer token.
 * Retries ONCE after a forced re-login when the vendor rejects the token — that is
 * the real safety net for expiry-parsing ambiguity.
 */
async function postForm<T>(source: VendorApiSource, path: string, fields: Record<string, string | undefined>, context: string): Promise<VendorApiEnvelope<T>> {
    const call = async(token: string) =>
        clientFor(source).post<VendorApiEnvelope<T>>(path, toFormData(fields), {
            headers: { Authorization: `Bearer ${token}` },
        });

    let response = await withRetry(async() => call(await getToken(source)), context);

    const unauthorized = response.status === 401 || response.status === 403;
    if (unauthorized) {
        loggerService.warn(`VENDOR-API [${source.VENDOR}]: ${context} got HTTP ${response.status} — refreshing token and retrying once`);
        clearToken(source.VENDOR);
        response = await withRetry(async() => call(await getToken(source)), `${context}-retry`);
    }

    if (response.status >= 400) throw new Error(`[${source.VENDOR}] ${context} failed with HTTP ${response.status}`);
    return response.data;
}

/**
 * Fetch orders within a date window. Dates are vendor-local strings.
 *
 * `modalityFilter` is sent verbatim as the `modalityName` field. It is a FILTER, not a
 * single modality — see `buildModalityFilter` for the quoting the vendor requires.
 */
export async function fetchWorkList(source: VendorApiSource, modalityFilter: string, fromDate: string, toDate: string): Promise<VendorApiRow[]> {
    // STEP 1 — the outgoing call, exactly as sent.
    loggerService.info(`VENDOR-API [1/6] REQUEST  POST ${source.BASE_URL}${source.WORKLIST_PATH}  modalityName=${modalityFilter}  FromDate="${fromDate}"  ToDate="${toDate}"`);
    const startedAt = Date.now();

    const envelope = await postForm<VendorApiRow>(source, source.WORKLIST_PATH, { modalityName: modalityFilter, FromDate: fromDate, ToDate: toDate }, `${source.VENDOR}-worklist`);

    if (envelope?.status === false) {
        // The vendor interpolates modalityName straight into a SQL WHERE clause, so a
        // quoting mistake surfaces here as "Unknown column 'US' in 'where clause'".
        throw new Error(`[${source.VENDOR}] worklist(${modalityFilter}) returned status=false: ${envelope?.message ?? ''}`);
    }

    // STEP 2 — what came back. `Data` vs `data` is normalised by envelopeRows.
    const rows = envelopeRows<VendorApiRow>(envelope);
    loggerService.info(`VENDOR-API [2/6] RESPONSE status=${envelope?.status} message="${envelope?.message ?? ''}" rows=${rows.length} in ${Date.now() - startedAt}ms`);
    if (rows.length) {
        const first = rows[0] as Record<string, unknown>;
        loggerService.info(`VENDOR-API [2/6] sample row: Test_ID=${first.Test_ID} PatientID=${first.PatientID} name="${first.PatientName}" modality=${first.ModalityName} proc="${first.ReqProcedureDescription}" at=${first.datetimeplo}`);
    }
    return rows;
}

/** POST an already-built body to the vendor's report endpoint. */
export async function uploadReport(source: VendorApiSource, uploadPath: string, fields: Record<string, string | undefined>): Promise<void> {
    const envelope = await postForm<unknown>(source, uploadPath, fields, `${source.VENDOR}-report-upload`);

    // Business failures arrive as HTTP 200 with status:false — throwing here is what
    // lets withRetry and the persistent queue treat them as retryable failures.
    if (envelope?.status !== true) {
        throw new Error(`[${source.VENDOR}] report upload rejected: status=${envelope?.status}, message=${envelope?.message ?? ''}`);
    }
}
