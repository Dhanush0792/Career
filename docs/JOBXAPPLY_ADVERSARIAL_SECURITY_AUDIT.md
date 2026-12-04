# JobXApply — Adversarial Security & Business Logic Penetration Audit

**Date:** 2026-11-26  
**Scope:** Full-stack audit (Frontend, Node.js REST API, Auth/JWT, Razorpay Payments, Entitlements, File Uploads, Browser Extension, Git History, Dependencies)  
**Machine-Readable Results:** `reports/jobxapply-security-results.json`  
**Executable Regression Suite:** `backend/adversarial-security-suite.js`

---

## 1. Executive Summary

An adversarial penetration audit was executed against an isolated local instance of `backend/sync-server.js` alongside static analysis of frontend DOM sinks, extension manifests, Git commit history, and `npm audit`.

* **Two genuine HIGH-severity vulnerabilities** were discovered and remediated during this audit:
  1. **Unauthenticated Initial Server/Profile Takeover (`sync-server.js`):** When the user database was empty and `INITIAL_SETUP_TOKEN` was unset, `GET /api/profile` and `POST /api/profile` bypassed authentication. Fixed to require `NODE_ENV !== "production"`, `INITIAL_SETUP_TOKEN` configured, and a matching `x-setup-token` header.
  2. **Suspended User JWT/Passcode Bypass (`sync-server.js` `getRequestUser`):** Accounts suspended via `/api/admin/users/:id/suspend` retained active API access via existing JWTs, Supabase tokens, or passcode hashes. Fixed to reject `status === "suspended"` across all 4 auth paths.
* **All 14 applicable adversarial scenarios (`SEC-A01`–`SEC-A14`, with `SEC-A10` N/A)** now **PASS (14/14)**, alongside `sec-verification.js` (**14/14**) and `backend/test-suite.js` (**56/56**).
* **Real PostgreSQL (`pg-integration-test.js`) and Live Razorpay E2E** remain **BLOCKED** locally (awaiting isolated local PG password / founder live verification), so **Paid Commercial Launch (`ENABLE_PUBLIC_CHECKOUT=true`) remains NO-GO** until verified.

---

## 2. Attack Surface Inventory & Authorization Matrix

| Surface / Endpoint | Unauthenticated | Free User | Pro User | Admin | Key Protections |
|---|---|---|---|---|---|
| `GET/HEAD /health`, `/api/health`, `/api/status` | Allow | Allow | Allow | Allow | No secrets; `503` in prod if PG down |
| `POST /api/auth/register`, `/api/auth/login` | Allow | Allow | Allow | Allow | `10/min` IP rate limit, lockout, optional Turnstile |
| `POST /api/report`, `POST /api/feedback` | Allow | Allow | Allow | Allow | `5/min` (`/api/report`), `10/10min` (`/api/feedback`), MIME/size caps |
| `POST /api/analytics/event` | Allow | Allow | Allow | Allow | `60/min` IP rate limit, strict event whitelist, 4 KB max |
| `GET/POST/DELETE /api/profile`, `/api/tracker` | **Deny (401)** | Own only | Own only | Own only | `activeUser.id` scoping, protected tier/role keys stripped |
| `POST /api/ats/analyze`, `/api/resume/generate`, `/api/cover-letter/generate` | Rate-limited | Quota-limited | Unlimited | Unlimited | Path traversal check, LaTeX command escaping, atomic quota reserve |
| `POST /api/create-order`, `/api/verify-payment`, `/api/payment/reconcile` | **Deny (401)** | Checkout gate | Checkout gate | Checkout gate | `ENABLE_PUBLIC_CHECKOUT=false`, server-side ₹199 price, HMAC-SHA256 |
| `POST /api/payment/webhook` | Signature req | N/A | N/A | N/A | Raw body HMAC-SHA256, `webhook_events` idempotency |
| `/api/admin/*` (users, stats, payments, grants, feedback, analytics) | **Deny (401)** | **Deny (403)** | **Deny (403)** | **Allow (200)** | `activeUser.role === "admin"`, email-confirmed `ADMIN_EMAILS`, audit logs |

---

## 3. Results for All 14 Mandatory Attack Scenarios

| Test ID | Scenario | Target | Expected | Actual | Status | Severity |
|---|---|---|---|---|---|---|
| `SEC-A01-INIT` | Unauthenticated Init Takeover | `GET/POST /api/profile` | `401`/`403` without `INITIAL_SETUP_TOKEN` | `GET=401, POST=401` | **PASS** | High (Fixed) |
| `SEC-A01` | Direct Admin Access & `alg:none` | `/api/admin/users` | `401`/`403` on unauth/user/expired/`alg:none` | `401, 403, 401, 401` | **PASS** | Critical |
| `SEC-A02` | IDOR / Broken Object-Level Auth | `/api/profile`, `/api/admin/users/:id/profile` | User A cannot read User B | `leaked=false, 403` | **PASS** | Critical |
| `SEC-A03` | Client-Side & Public Secret Exposure | `/api/status`, `/health`, JS/ZIPs | Zero confidential secrets exposed | `hasSecret=false` (only public Supabase `anon` key in client) | **PASS** | Critical |
| `SEC-A04` | Price & Currency Manipulation | `POST /api/create-order` | `400` on `amount=100` or `USD` | `amt=400, cur=400` | **PASS** | Critical |
| `SEC-A05` | Invalid Numeric & Type Inputs | `POST /api/create-order`, `/api/analytics/event` | `400` on `-19900`, `0`, `1e99` | `400, 400, 400` | **PASS** | High |
| `SEC-A06` | Fake Payment & Entitlement Activation | `POST /api/verify-payment` | `404`/`400` & tier stays `free` | `verify=404, tier=free` | **PASS** | Critical |
| `SEC-A07` | Replay, Forgery & Race Conditions | `POST /api/payment/webhook` + mocked concurrency | Invalid sig `400`; concurrent idempotent | `status=400`; `41/41` in `payment-test-suite.js` | **PASS** | Critical |
| `SEC-A08` | Mass Assignment & Privilege Escalation | `POST /api/profile` (`tier:pro, role:admin`) | Tier stays `free`, admin `403` | `tier=free, admin=403` | **PASS** | Critical |
| `SEC-A09` | Brute Force & Suspended Account | `POST /api/auth/login`, `GET /api/profile` | Suspended `401`, brute force `429` | `suspended=401, brute=429` | **PASS** | High (Fixed) |
| `SEC-A10` | AI Prompt Injection | ATS & Cover Letter Engines | No LLM prompt execution | Algorithmic keyword/regex only | **N/A** | Info |
| `SEC-A11` | Cross-Site Scripting (XSS) | `POST /api/report`, `/api/ats/analyze`, Admin UIs | JSON API + `escapeHtml`/`escHtml` | `report=200, ats=200`, UIs escaped | **PASS** | Medium |
| `SEC-A12` | Malicious File Upload & Path Traversal | `POST /api/feedback`, `/api/resume/generate` | SVG `400`, traversal `400`, LaTeX escaped | `svg=400, trav=400, latexEsc=true` | **PASS** | High |
| `SEC-A13` | Git History & Dependency Leakage | `git log`, `npm audit` | 0 `.env` commits, 0 CVEs | `0 .env commits`, `0 npm vulns` | **PASS** | Info |
| `SEC-A14` | Database Injection | `GET /api/jobs/search`, `db.js` | Parameterized `$1..$N` queries | `status=200`, zero SQL string concat | **PASS** | Critical |

---

## 4. Additional Security Findings

- **Positive Controls Verified:**
  - `npm audit` reported **0 vulnerabilities** across both root and `backend/`.
  - `git log --all --oneline -- "*.env" "backend/.env" ".env"` returned **0 commits** — no `.env` file was ever committed.
  - `netlify.toml` enforces `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Strict-Transport-Security`, and `frame-ancestors 'none'`.
  - `extension/manifest.json` restricts `externally_connectable.matches` to `https://jobxapply.netlify.app/*` only.
- **Residual Accepted / Deferred Risks:**
  - `netlify.toml` CSP `script-src` retains `'unsafe-inline'` due to inline scripts across HTML pages (mitigated by strict `escapeHtml`/`escHtml`/`DOMPurify` usage).
  - In-memory IP rate limiters reset on Render server restarts (zero-budget single-instance trade-off).
  - `ALLOWED_EXTENSION_IDS` is empty locally until Edge Add-ons publication (Render fails closed in production when empty).

---

## 5. Remediation Completed & Exact Files Modified

1. **`backend/sync-server.js`:**
   - Blocked unauthenticated `isUninitialized` access on `GET /api/profile` and `POST /api/profile` unless `NODE_ENV !== "production"`, `INITIAL_SETUP_TOKEN` is set, and `x-setup-token` matches.
   - Blocked `user.status === "suspended"` across all 4 authentication paths in `getRequestUser(req)`.
2. **`backend/adversarial-security-suite.js`:** Created executable 15-check adversarial penetration suite (`14 PASS, 0 FAIL, 1 N/A`).
3. **`reports/jobxapply-security-results.json`:** Generated structured test results JSON.

---

## 6. Remaining Blocked / Unverified Tests & Launch Recommendations

* **Blocked Locally:** `backend/pg-integration-test.js` (requires local `postgres` password via `TEST_DATABASE_URL`), live Razorpay Live Mode checkout, and manual live-portal Edge QA.
* **Credential Rotation:** Not required (zero secret leaks found in codebase or Git history).
* **Free Beta Security Recommendation:** **CONDITIONAL GO** — Push remediations (`sync-server.js` fixes) to `main` and verify `/health` and `/api/profile` (401 unauthenticated).
* **Paid Commercial Launch Security Recommendation:** **NO-GO (Hold)** — Keep `ENABLE_PUBLIC_CHECKOUT=false` until `pg-integration-test.js` passes and 1 founder-verified Live Mode ₹199 checkout completes.
