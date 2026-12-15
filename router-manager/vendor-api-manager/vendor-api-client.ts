/**
 * @file  vendor-api-client.ts
 * @description Generic REST client for third-party order sources.
 *
 * Vendor-neutral on purpose. Everything vendor-specific (base URL, credentials,
 * endpoint paths) comes from the VendorApiSource/VendorApiConnection config, so
 * adding a vendor needs NO change here.
 *
 * Why not reuse `utilities/axios-instance`: that is a module-level singleton whose
 * baseURL is bound to the Spark backend and whose interceptor injects Spark's own
 * token. `api-manager/auth-client` is likewise a single-tenant token cache. Neither
 * can hold a second set of credentials, so this file keeps its own KEYED caches.
 */

import axios, { AxiosInstance } from 'axios';
import { VendorApiSource } from '../models-manager/configuration-service.model';
import { VendorApiConnection, VendorApiEnvelope, VendorApiRow, VendorApiToken } from '../models-manager/vendor-api.model';
import { CONSTANT, loggerService, withRetry } from '../utilities';
import { maskPhi } from '../utilities/phi-mask';

/** One axios instance and one token per VENDOR key — keyed, never global. */
const clients = new Map<string, AxiosInstance>();
const tokens = new Map<string, VendorApiToken>();

function clientFor(conn: VendorApiConnection): AxiosInstance {
    const existing = clients.get(conn.VENDOR);
    if (existing) return existing;

    const created = axios.create({
        baseURL: conn.BASE_URL.replace(/\/+$/, ''),
        timeout: CONSTANT.VENDOR_API.API_TIMEOUT_MS,
        // Vendors return `status:false` with HTTP 200, and some return 4xx bodies we
        // want to log; treat only 5xx as transport failures.
        validateStatus: (s) => s < 500,
    });

    clients.set(conn.VENDOR, created);
    return created;
}

/** Build the multipart/form-data body for one call (form vendors such as ITDose). */
function buildRequestBody(fields: Record<string, unknown>): FormData {
    return toFormData(fields as Record<string, string | undefined>);
}

/** Build a multipart body. Form-data vendors use string/undefined fields. */
function toFormData(fields: Record<string, string | undefined>): FormData {
    const form = new FormData();

    for (const [key, value] of Object.entries(fields)) {
        if (value !== undefined && value !== null) {
            form.append(key, value);
        }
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

    const m = String(raw)
        .trim()
        .match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2}):(\d{2})\s*(AM|PM)?$/i);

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
 * The same vendor is inconsistent about casing — its login returns lowercase
 * `data` while its worklist returns capital `Data` — so accept either rather
 * than trusting one spelling.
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
 * POST a vendor request with either multipart/form-data or JSON body.
 *
 * Authentication is optional. Vendors configured with AUTH='none' (push-only vendors
 * with no polled VendorApiSource, e.g. Labmat) are called without a Bearer token and
 * without the 401/403 re-login retry.
 */
async function postForm<T = unknown>(conn: VendorApiConnection, source: VendorApiSource | undefined, path: string, fields: Record<string, unknown>, context: string): Promise<VendorApiEnvelope<T>> {
    const requiresAuth = conn.AUTH !== 'none';
    if (requiresAuth && !source) {
        // Guards against a config mistake rather than crashing inside getToken() with an
        // unhelpful "Cannot read properties of undefined" — e.g. a push-only destination
        // (no matching VendorApiSource) left without an explicit AUTH: 'none'.
        throw new Error(
            `[${conn.VENDOR}] ${context}: AUTH requires a bearer token but no VendorApiSource is configured for this vendor — set the destination's AUTH to 'none' or add a matching source`,
        );
    }

    const call = async(token?: string) => {
        const headers: Record<string, string> = {};
        if (requiresAuth && token) headers.Authorization = `Bearer ${token}`;

        return clientFor(conn).post<VendorApiEnvelope<T> | T>(path, buildRequestBody(fields), { headers });
    };

    let response = requiresAuth ? await withRetry(async() => call(await getToken(source as VendorApiSource)), context) : await withRetry(async() => call(), context);

    const unauthorized = response.status === 401 || response.status === 403;

    // Only authenticated vendors can recover from 401/403 by re-authenticating.
    if (requiresAuth && unauthorized) {
        loggerService.warn(`VENDOR-API [${conn.VENDOR}]: ${context} got HTTP ${response.status} — refreshing token and retrying once`);
        clearToken(conn.VENDOR);
        response = await withRetry(async() => call(await getToken(source as VendorApiSource)), `${context}-retry`);
    }

    // Success for this low-level client means an HTTP 2xx response.
    if (response.status < 200 || response.status >= 300) {
        throw new Error(`[${conn.VENDOR}] ${context} failed with HTTP ${response.status}`);
    }

    return response.data as VendorApiEnvelope<T>;
}

/**
 * Fetch orders within a date window. Dates are vendor-local strings.
 *
 * `modalityFilter` is sent verbatim as the `modalityName` field. It is a FILTER, not a
 * single modality — see `buildModalityFilter` for the quoting the vendor requires.
 */
export async function fetchWorkList(source: VendorApiSource, modalityFilter: string, fromDate: string, toDate: string): Promise<VendorApiRow[]> {
    // Polled sources are always bearer + multipart; the connection shape is what the
    // client speaks now that push-only destinations exist too.
    const conn: VendorApiConnection = {
        VENDOR: source.VENDOR,
        BASE_URL: source.BASE_URL,
        AUTH: 'bearer',
        BODY_FORMAT: 'form',
        LOGIN_PATH: source.LOGIN_PATH,
        USERNAME: source.USERNAME,
        PASSWORD: source.PASSWORD,
        CLIENT: source.CLIENT,
        STATIC_TOKEN: source.STATIC_TOKEN,
    };

    // STEP 1 — the outgoing call, exactly as sent.
    loggerService.info(`VENDOR-API [1/6] REQUEST  POST ${source.BASE_URL}${source.WORKLIST_PATH}  modalityName=${modalityFilter}  FromDate="${fromDate}"  ToDate="${toDate}"`);
    const startedAt = Date.now();

    const envelope = await postForm<VendorApiRow>(conn, source, source.WORKLIST_PATH, { modalityName: modalityFilter, FromDate: fromDate, ToDate: toDate }, `${conn.VENDOR}-worklist`);

    if (envelope?.status === false) {
        // The vendor interpolates modalityName straight into a SQL WHERE clause, so a
        // quoting mistake surfaces here as "Unknown column 'US' in 'where clause'".
        throw new Error(`[${conn.VENDOR}] worklist(${modalityFilter}) returned status=false: ${envelope?.message ?? ''}`);
    }

    // STEP 2 — what came back. `Data` vs `data` is normalised by envelopeRows.
    const rows = envelopeRows<VendorApiRow>(envelope);
    loggerService.info(`VENDOR-API [2/6] RESPONSE status=${envelope?.status} message="${envelope?.message ?? ''}" rows=${rows.length} in ${Date.now() - startedAt}ms`);
    if (rows.length) {
        const first = rows[0] as Record<string, unknown>;
        loggerService.info(`VENDOR-API [2/6] sample row: Test_ID=${first.Test_ID} PatientID=${maskPhi(first.PatientID)} modality=${first.ModalityName} proc="${first.ReqProcedureDescription}" at=${first.datetimeplo}`);
    }
    return rows;
}

/**
 * PUT raw report bytes (BODY_FORMAT 'binary'), e.g. the Labmat Receive Report API.
 *
 * `query` carries the identifiers as URL parameters. The configured TOKEN, when set, is
 * added to the same query string. Any non-2xx answer throws with the status and the
 * vendor's message. The token is never part of the error text.
 */
export async function uploadBinaryReport(conn: VendorApiConnection, uploadPath: string, query: Record<string, string | undefined>, body: Buffer): Promise<void> {
    const params: Record<string, string> = {};
    if (conn.TOKEN) params.token = conn.TOKEN;
    for (const [key, value] of Object.entries(query)) {
        if (value) params[key] = value;
    }

    const response = await clientFor(conn).put(uploadPath, body, { params, headers: { 'Content-Type': 'application/octet-stream' } });

    if (response.status < 200 || response.status >= 300) {
        const reason = (response.data as { message?: unknown } | undefined)?.message;
        throw new Error(`[${conn.VENDOR}] report-upload failed with HTTP ${response.status}${typeof reason === 'string' ? `: ${reason}` : ''}`);
    }
}

/**
 * POST an already-built body to the vendor's report endpoint.
 *
 * JSON vendors (e.g. Labmat) use HTTP 2xx as the success rule and do not require
 * an envelope/status:true response. Existing form/envelope vendors (e.g. ITDose)
 * keep the original status:true check. `source` is undefined for push-only vendors
 * with no polled VendorApiSource — valid only when `conn.AUTH === 'none'`.
 */
export async function uploadReport(conn: VendorApiConnection, source: VendorApiSource | undefined, uploadPath: string, fields: Record<string, unknown>): Promise<void> {
    const envelope = await postForm(conn, source, uploadPath, fields, `${conn.VENDOR}-report-upload`);

    // Envelope vendors require HTTP 2xx + status:true.
    if (envelope?.status !== true) {
        throw new Error(`[${conn.VENDOR}] report upload rejected: status=${envelope?.status}, message=${envelope?.message ?? ''}`);
    }
}
