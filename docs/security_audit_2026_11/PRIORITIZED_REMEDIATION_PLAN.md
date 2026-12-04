# Prioritized Remediation Plan (P0–P4)

All remediations preserve existing architecture and carry **$0 external cost**.

---

## P0 — Immediate Security Fixes (Block All External Testing / Extension / Beta)

| ID | Findings | Files Affected | Proposed Change | Regression Risk & Verification |
|---|---|---|---|---|
| **P0-1** | `F-01` | `extension/content.js:4-17, 1586-1691`, `extension/background.js:803` | Replace wildcard/substring `isAuthorizedAppOrigin()` with exact origin allowlist (`https://jobxapply.netlify.app`, plus `http://localhost:*` only in dev). Remove `file://` and `*.netlify.app` / `*.vercel.app` / substring checks. | **Low** — Verify web-to-extension sync on exact `jobxapply.netlify.app` origin. Add negative origin-spoof unit test. |
| **P0-2** | `F-02` | `backend/sync-server.js:909-917, 1909-1910, 2437-2442` | Never reflect untrusted `Origin` or fall back to `"*"` with `Access-Control-Allow-Credentials: true`; omit CORS headers when `writeCorsHeaders` rejects the origin. | **Low** — Test cross-origin `Origin: https://evil.example` against `/api/events` & `/api/admin/database/backup`. |
| **P0-3** | `F-03` | `backend/db.js:621-686`, `backend/auth-handler.js:104-191`, `backend/sync-server.js:1890` | Include `status: u.status` in PG `getUserByEmail`, `getUserById`, `getUserByPasscodeHash`; reject `status === 'suspended'` in `loginUser`, `loginAdmin`, and `/api/events` SSE. | **Low** — Add PG & runtime test verifying suspended user gets 401 on login, API, and SSE. |
| **P0-4** | `F-06` | `frontend/auth.html:305-308` | Validate `redirect` by parsing `new URL(redir, window.location.origin)` and requiring `parsed.origin === window.location.origin` and safe relative path. | **Low** — Test `?redirect=javascript:alert(1)` and `?redirect=//evil.com` are rejected. |
| **P0-5** | `F-10` | `frontend/admin/portal-maps.html:441-490` | Wrap `p.name`, `p.tier`, `p.urlPattern`, `key`, `selector`, and `e.message` in `escapeHtml()` before `innerHTML`. | **Low** — Verify admin map editor with `<img src=x onerror=...>` payload. |
| **P0-6** | `F-11` | `extension/content.js:63, 543, 836, 1080, 1734`, `extension/shared.js:5, 59` | Block autofill on `input[type="password"]`, hidden inputs, and payment fields; remove `JobXApply@${company}2026!` generator; escape `value` in `showKnockoutSuggestion` (use `textContent`). | **Low** — Verify password inputs stay untouched during autofill. |
| **P0-7** | `F-12` | `backend/sync-server.js:979` | Wrap `new URL(req.url, ...)` in `try/catch` and return `400 Bad Request` on invalid `Host` or URL. | **Low** — Send malformed `Host: bad host` header and assert `400` without crash. |

---

## P1 — Required Before Public Free Beta

| ID | Findings | Files Affected | Proposed Change | Verification |
|---|---|---|---|---|
| **P1-1** | `F-04` | `backend/db.js:402-429, 542-1704` | When `NODE_ENV === "production"` and `DATABASE_URL` is set, fail closed (`503`) if PG is not ready or errors, instead of falling back to local JSON/in-memory stores. | Fault-injection test with bad PG connection string in `NODE_ENV=production`. |
| **P1-2** | `F-07` | `frontend/shared-shell.js`, `frontend/dashboard.html`, `extension/*` | Stop dispatching raw `token`, `passcode`, and profile on `window` `CustomEvent`s; use `chrome.runtime.sendMessage` via `externally_connectable` (exact `https://jobxapply.netlify.app/*`). | Verify extension pairing & profile sync without `window` events. |
| **P1-3** | `F-08` | `frontend/shared-shell.js:200-208`, `frontend/public-nav.js:383` | On logout, also remove all `sb-*-auth-token` keys from `localStorage`/`sessionStorage` and call `supabaseClient.auth.signOut()` when present. | Login via OAuth, click Log Out, reload & press Back — confirm session stays cleared. |
| **P1-4** | `F-09` | `frontend/shared-shell.js:371-382`, `frontend/admin/admin-shell.js:132-186` | Do not trust `localStorage.jxa_role` over JWT/server `/profile` response; fix BFCache guard `&&` → `\|\|` so missing token always redirects. | Tamper `localStorage.jxa_role='admin'` as Free user and verify redirect. |
| **P1-5** | `F-13` | `backend/sync-server.js:995-1001` | Replace undefined `verifyAuthToken(token)` in maintenance check with `getRequestUser(req)` (or `activeUser`). | Toggle maintenance mode and send authenticated admin & user requests. |
| **P1-6** | `F-14`, `F-15` | `backend/sync-server.js:802-894, 2458-2469` | Stop trusting `user_metadata.email_confirmed`; fail closed if `JWT_SECRET` is missing in production; align impersonation token signing/claims with `getRequestUser`. | Verify admin impersonation & unverified email rejection. |
| **P1-7** | `F-21` | `frontend/jobxapply-extension.zip` | Rebuild `frontend/jobxapply-extension.zip` from `extension/` and add a CI/test check asserting file sizes/hashes match. | Diff ZIP contents against `extension/` (0 mismatches). |

---

## P2 — Required Before Paid Launch

| ID | Findings | Files Affected | Proposed Change | Verification |
|---|---|---|---|---|
| **P2-1** | `F-05`, `F-16` | `backend/sync-server.js:2962-3357` | Remove `preview: true` quota bypass (or return truncated preview only); require auth or strict quota accounting for full LaTeX generation; release reserved slot if template validation fails. | Automated test asserting 3rd `preview: true` export fails with `403 QUOTA_EXCEEDED`. |
| **P2-2** | `F-19` | `backend/sync-server.js:1990, 2515` | Route admin `/tier` and `PUT /profile` tier changes through `subscription_entitlements` (or `adminGrantPro` / revoke) so DB state stays consistent. | Grant/revoke via admin `/tier` and check `/api/subscription`. |
| **P2-3** | `F-22`, `F-29` | `backend/sync-server.js:1335-1353, 3003, 3278` | Validate decoded PNG/JPEG/WebP magic bytes on `/api/feedback`; use `Object.hasOwn(templates, templateId)` and sanitize 500 error messages. | Upload disguised `.txt` as `image/png` → expect 400; send `templateId: "toString"` → expect 400. |
| **P2-4** | `F-23` | `frontend/ats-checker.html`, `cover-letter.html`, `auth*.html` | Add `integrity="sha384-..." crossorigin="anonymous"` SRI attributes to all `cdnjs` / `jsdelivr` scripts. | Load pages with CSP & verify zero SRI console errors. |
| **P2-5** | `F-24`, `F-30` | `backend/email-service.js:40-52`, `backend/sync-server.js:3406-3412` | Fail loudly (log + return `mocked: true, ok: false` in `NODE_ENV=production`) if `RESEND_API_KEY` is missing; fix `receipt.receiptId` & `subscription.expiresAt` in `sendProActivationReceipt`. | Unit test receipt email payload fields. |

---

## P3 / P4 — Post-Launch Hardening & Maintenance

- **P3-1 (`F-17`, `F-18`, `F-28`)**: Add LRU/TTL cleanup to `loginFailures`, `__jxaFunnelDedupe`, `revokedTokens`, `sentIdempotencyKeys`; read rightmost trusted proxy IP in `getClientIp`; add per-user rate limits on `/api/create-order` & `/api/payment/reconcile`.
- **P3-2 (`F-20`, `F-32`)**: Migrate inline `<script>` blocks to external scripts to eliminate `'unsafe-inline'` from `netlify.toml` CSP; evaluate `HttpOnly; Secure` cookie sessions for web auth.
- **P4-1 (`F-25`, `F-26`, `F-27`, `F-31`)**: Add `Secure` to `Set-Cookie`; configure `pg.Pool` `max`/`idleTimeoutMillis`/`connectionTimeoutMillis`; remove `pgInitError` from public `/api/status`; disable `localhost` CORS & mock `jobs-db.json` fallback in production; escape `innerHTML` in `extension/popup.js`, `sidepanel.js`, `contact.html`, `settings.html`.
