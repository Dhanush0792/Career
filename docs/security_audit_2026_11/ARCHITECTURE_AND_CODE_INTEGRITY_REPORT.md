# Architecture, Code Integrity & Test Suite Reliability Report

## 1. Architectural & Code Integrity Findings

| ID | Severity | Location | Issue & Impact |
|---|---|---|---|
| `F-04` | **HIGH** | `backend/db.js:402-429, 542-1704` | **Fail-Open DB Fallback**: Non-payment operations silently fall back to local JSON files or `memPaymentStore` when PG fails or during async startup, risking split-brain state or lost writes in production. |
| `F-12` | **HIGH** | `backend/sync-server.js:979` | **Uncaught `new URL()` Crash DoS**: `new URL(req.url, \`http://${req.headers.host || "localhost"}\`)` runs outside `try/catch`; malformed `Host` headers throw `ERR_INVALID_URL` unhandled rejections. |
| `F-13` | **MEDIUM** | `backend/sync-server.js:995-1001` | **Maintenance Mode `ReferenceError`**: Calls undefined `verifyAuthToken(token)` when maintenance mode is active, crashing authenticated requests. |
| `F-15` | **MEDIUM** | `backend/sync-server.js:802-894, 2458-2469` | **JWT Secret Split & Impersonation Mismatch**: Impersonation signs with `JWT_SECRET` using `{ sub }` while `getRequestUser` step 1 expects `SUPABASE_JWT_SECRET` and step 3 checks `decodedLocal.id || decodedLocal.userId`. |
| `F-17` | **MEDIUM** | `sync-server.js:462, 1439`; `auth-handler.js:251`; `email-service.js:9` | **Unbounded In-Memory Maps**: `loginFailures` (1–4 attempts), `__jxaFunnelDedupe`, `revokedTokens`, and `sentIdempotencyKeys` grow without TTL or cap. |
| `F-24` | **MEDIUM** | `backend/email-service.js:40-43, 52` | **Silent Mock Email in Production**: Missing `RESEND_API_KEY` returns `{ ok: true, mocked: true }`, falsely reporting email delivery. |
| `F-31` | **LOW** | `backend/routes-jobs.js:51, 86-100`; `sync-server.js:611-615` | Localhost URL fallback in Adzuna mapper, mock `jobs-db.json` fallback, and localhost CORS allowed in `NODE_ENV=production`. |
| — | **LOW** | `backend/db.js:221, 239, 821, 1197, 1989` | Silent `catch (e) {}` blocks swallow DB schema/file-read errors without logging. |

---

## 2. Test Suite Integrity & False-Pass Assessment

| Suite | Executed Result | Evidence Method | Critical Reliability Limitations |
|---|---|---|---|
| `backend/adversarial-security-suite.js` | 16 PASS, 1 N/A | `LOCAL_RUNTIME_TEST` + `MOCK_TEST` | Runs against local server; does not test PG `status='suspended'`, `preview: true` bypass, or `X-Forwarded-For` spoofing. |
| `backend/test-suite.js` | 49 PASS, 0 FAIL | `LOCAL_RUNTIME_TEST` | Payment tests only check negative 401/400/404 paths; email test exercises mocked mode. |
| `backend/payment-test-suite.js` | 39 PASS, 0 FAIL | `MOCK_TEST` | Uses `createMockRzp` and in-memory transaction adapter; does not verify real PostgreSQL `FOR UPDATE` locks or Razorpay API. |
| `backend/monetization-test-suite.js` | 28 PASS, 0 FAIL | `LOCAL_RUNTIME_TEST` (JSON) | Explicitly sets `DATABASE_URL: ""`; skips PostgreSQL `usage_counters` / `usage_operations` and leaves temp `TEST_DATA_DIR`. |
| `backend/feedback-test-suite.js` | 11 PASS, 0 FAIL | `LOCAL_RUNTIME_TEST` (JSON) | Explicitly sets `DATABASE_URL: ""`; does not test spoofed magic bytes, >1.5MB cap, or >4 screenshot limit. |
| `backend/pg-integration-test.js` | **BLOCKED** | `REAL_DATABASE_TEST` | Requires `TEST_DATABASE_URL` (not set locally); still uses `mockRzp` and checks `pg_tables.rowsecurity` rather than querying as `anon`/`authenticated`. |
| `extension/test-verifier.js` | 104 PASS, 0 FAIL | `MOCK_TEST` | Uses Node `MockDOMNode` / `MockDataTransfer`; does not execute inside Chromium/Edge MV3 runtime or test `isAuthorizedAppOrigin()`. |
