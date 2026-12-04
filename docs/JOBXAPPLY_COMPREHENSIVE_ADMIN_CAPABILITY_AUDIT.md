# JobXApply — Comprehensive Admin Panel, Business Operations & Administrative Capability Audit

**Audit Date:** 2026-11-26  
**Audit Mode:** Strictly READ-ONLY inspection + non-destructive synthetic local runtime verification  
**Report Scope:** `frontend/admin/*`, `frontend/shared-shell.js`, `backend/sync-server.js`, `backend/db.js`, `backend/auth-handler.js`, `backend/payment-service.js`, `backend/entitlement-service.js`, `backend/email-service.js`, `backend/plan-catalog.js`, `backend/legal-config.js`, `netlify.toml`

---

## 1. Executive Summary

JobXApply currently has **13 admin HTML pages** (`frontend/admin/*.html`), **1 dedicated admin shell** (`frontend/admin/admin-shell.js`), **1 shared app shell** (`frontend/shared-shell.js`), and **38 admin-related HTTP routes** in `backend/sync-server.js`. The system is designed for a **solo-operated product** using a single `admin` role backed by `users.role === "admin"` and an `ADMIN_EMAILS` allowlist.

While core read/write foundations exist for user management, payments/grants, conversion funnel analytics, CMS hero/maintenance configuration, and feedback triage, the audit uncovered **several critical functional breakages, security/privacy gaps, and misleading/ephemeral metrics**:

1. **Completely Broken Page (`frontend/admin/feedback.html`)**: Duplicate `const tbody` declarations at lines `279` and `304` throw `SyntaxError: Identifier 'tbody' has already been declared` at parse time, preventing the entire feedback management UI from executing.
2. **Unreachable Admin Login Page (`frontend/admin/login.html`)**: `login.html` loads `../shared-shell.js?v=2` (line `11`), which auto-executes `requireAuth()` (line `470`), immediately redirecting unauthenticated or non-admin visitors away before they can submit the login form.
3. **Broken Portal Map Persistence (`POST /api/maps`)**: `sync-server.js:2105` enforces admin authorization on `POST /api/maps`, but **no route handler implements `POST /api/maps`**, returning `HTTP 404` when `portal-maps.html` attempts to save changes.
4. **Silent Tier vs. Entitlement Desync**: `/api/admin/users/:id/tier` (`sync-server.js:2164, 2167`) calls `db.revokeUserEntitlement` and `db.grantUserEntitlement`, **neither of which exists in `backend/db.js`**, silently swallowing errors via `.catch(() => {})` and leaving `subscription_entitlements` out of sync with `users.tier`. `PUT /api/admin/users/:id/profile` (`2721-2726`) also mutates `users.tier` without updating `subscription_entitlements`.
5. **Misleading / Ephemeral Controls**:
   - `frontend/admin/tools.html` (`168-178, 191`) renders hardcoded fake `fallbackToolMetrics` before/when the backend is unreachable.
   - `platformConfig` (banner, feature flags, ATS role presets), `toolUsageCounters`, `adminActivityLog`, `accessAuditLog`, `apiErrorLog`, and rate-limit/lockout maps are **in-memory only** and reset on every Render restart/cold start.
   - `GET /api/admin/access-log` (`2513`) is permanently empty because `logAccessAudit()` is only called in unreachable duplicate routes (`2466, 2481, 2503`).
   - `GET /api/admin/database/backup` (`2610`) calls `db.getDatabaseBackup()`, which **only reads local JSON files** (`db.js:1515-1540`) and does **not** back up PostgreSQL tables.
6. **Weak Route Validation on User Mutation Endpoints**: `sync-server.js:2144-2270` (`/tier`, `/role`, `/status`, `/suspend`, `/reinstate`) omit `req.method` checks and `readBody()` size limits.

---

## 2. Complete Admin Architecture

```
[Admin Browser]
   ├── frontend/shared-shell.js (auto-runs requireAuth() on parse; JWT-only role check)
   ├── frontend/admin/admin-shell.js (renderAdminNav, adminFetch, verifyAdminAccess, adminLogout)
   └── frontend/admin/*.html (13 pages)
          │  HTTPS + Bearer JWT
          ▼
[Node HTTP Server: backend/sync-server.js]
   ├── Pre-Gate Public: GET /api/admin/banner, GET /api/admin/features, POST /api/admin/login
   ├── Central Admin Gate (line 2105): activeUser?.role === "admin" + 30 req/min per-admin limit
   ├── Admin APIs (/api/admin/*, /api/reports, POST /api/maps [missing])
   └── Services: auth-handler.js, db.js, payment-service.js, entitlement-service.js, email-service.js
          │
          ├──► PostgreSQL (17 tables via db.js, RLS enabled)
          ├──► Local JSON / Disk (database/platform-cms.json, frontend/llms*.txt, database/portal-maps.json)
          └──► In-Memory Ephemeral State (platformConfig, toolUsageCounters, adminActivityLog, ipRateLimits, loginFailures)
```

---

## 3. Admin Navigation Hierarchy

`admin-shell.js:79-114` (`renderAdminNav`) renders **12 links**, omitting `portal-maps.html`, and shadows `shared-shell.js:1697-1734` (`ADMIN_NAV_ITEMS`, 5 links):

- **Primary Bar (`admin-shell.js:80-93`)**: `Overview` (`index.html`) → `Live CMS` (`cms.html`) → `SEO & AI` (`seo.html`) → `Users` (`users.html`) → `Payments` (`payments.html`) → `Tools` (`tools.html`) → `Flags` (`content.html`) → `Access` (`access.html`) → `Issues` (`reports.html`) → `Feedback` (`feedback.html`) → `System` (`system.html`) → `Analytics` (`analytics.html`), plus `Back to App` (`../dashboard.html`) and `Logout` (`adminLogout()`).
- **Orphaned / Hidden Pages**:
  - `portal-maps.html` — Not in `admin-shell.js` navbar; only linked from `content.html:312`. Calls `renderAdminNav('content.html')` (`portal-maps.html:378`), mis-highlighting `Flags`.
  - `login.html` — Unreachable due to `shared-shell.js` `requireAuth()`.

---

## 4. Administrative Page Inventory

| Page | URL | Purpose | Key Actions | Backend Endpoints | DB / Storage | Status |
|---|---|---|---|---|---|---|
| Overview | `/admin/index.html` | Executive dashboard & activity feed | View KPIs, 15s log poll | `/api/status`, `/api/admin/stats`, `/api/admin/tool-usage`, `/api/admin/banner`, `/api/admin/activity-log` | `users`, `userdata`, `reports`, `telemetry`, in-memory counters | Working (static privacy/env labels) |
| Live CMS | `/admin/cms.html` | Hero copy & maintenance mode | Edit/publish hero & maintenance toggle | `GET/POST /api/admin/cms` | `database/platform-cms.json` | Working (no mobile grid breakpoint) |
| SEO & AI | `/admin/seo.html` | Edit `llms.txt` & `llms-full.txt` | View `sitemap.xml`, save AI files | `GET/POST /api/admin/llms-config` | `frontend/llms.txt`, `frontend/llms-full.txt` | Working (crawler cards hardcoded) |
| Users | `/admin/users.html` | User registry, profile drawer, actions | Search/filter, CSV export, tier/role/suspend/delete/impersonate | `GET /api/admin/users`, `GET .../profile`, `POST .../tier|role|suspend|reinstate|impersonate`, `DELETE .../users/:id` | `users`, `userdata`, `deleted_user_tombstones`, `admin_audit_logs` | Partial (tier desyncs entitlements; impersonate env-gated) |
| Payments | `/admin/payments.html` | Revenue KPIs, ledger, webhooks, Pro grants | Filter env, manual grant/revoke Pro | `GET /api/admin/payments`, `POST /api/admin/grants` | `payments`, `refunds`, `webhook_events`, `subscription_entitlements`, `admin_audit_logs`, `analytics_events` | Working |
| Tools | `/admin/tools.html` | Tool usage counters & reliability | Refresh counters | `GET /api/admin/tool-usage` | In-memory `toolUsageCounters` | Misleading (fake `fallbackToolMetrics` on load/offline) |
| Flags | `/admin/content.html` | Banner, feature flags, ATS presets | Save banner, toggle 5 flags, CRUD presets | `GET/POST /api/admin/banner`, `GET/POST /api/admin/features`, `GET/POST/DELETE /api/admin/role-presets` | In-memory `platformConfig` | Ephemeral (lost on Render restart) |
| Access | `/admin/access.html` | IP rate-limits, lockouts, audit log | Unblock IP, unlock account | `GET /api/admin/rate-limits`, `POST .../unblock`, `GET /api/admin/access-log` | In-memory `ipRateLimits`, `loginFailures`, `accessAuditLog` | Partial (`access-log` always empty) |
| Issues | `/admin/reports.html` | Extension broken-selector reports | Mark report resolved | `GET /api/reports`, `POST /api/admin/issues/:id/resolve` | `reports` | Working |
| Feedback | `/admin/feedback.html` | User feedback, bugs, screenshots | Filter, search, update status/notes | `GET /api/admin/feedback`, `POST /api/admin/feedback/:id/update` | `feedbacks`, `admin_audit_logs` | **BROKEN** (`SyntaxError`: duplicate `const tbody` at lines 279 & 304) |
| System | `/admin/system.html` | Server health, rate limits, DB backup | Refresh health, unblock IP/email, download backup | `GET /api/admin/system/health`, `GET /api/admin/rate-limits`, `POST .../unblock`, `GET /api/admin/database/backup` | In-memory process/maps, JSON files only | Partial (backup ignores PostgreSQL; duplicates `access.html`) |
| Analytics | `/admin/analytics.html` | Aggregate metrics & 8-step funnel | View counts & funnel | `GET /api/admin/analytics` | `users`, `userdata`, `reports`, `telemetry`, `analytics_events`, in-memory counters | Working (no date filter; static `Healthy` label) |
| Portal Maps | `/admin/portal-maps.html` | Edit portal CSS selectors & test regex | Edit/add/delete selectors, regex test | `GET /api/maps`, `POST /api/maps` | `database/portal-maps.json` | **BROKEN** (`POST /api/maps` returns 404; `+ ADD NEW PORTAL` is `alert()` stub; orphaned) |
| Login | `/admin/login.html` | Password-based admin login | Email + password form | `GET /api/profile`, `POST /api/admin/login` | `users` | **BROKEN** (`shared-shell.js` `requireAuth()` bounces visitors before login) |

---

## 5. Administrative Role & Permission Matrix

JobXApply uses a **single administrative role (`role === "admin"`)**. There are no `owner`, `super_admin`, `support`, `finance`, `analytics`, or `read_only` sub-roles.

| Role | Pages Accessible | Backend Endpoints | Read | Write | Delete | Financial / Grants | Config / CMS |
|---|---|---|---|---|---|---|---|
| `admin` | All 13 `/admin/*.html` | All `/api/admin/*`, `/api/reports`, `POST /api/maps` (404) | Full (incl. user profiles, feedback screenshots, payments) | Users, tiers, roles, status, CMS, `llms.txt`, flags, banner, presets, feedback | Users (`DELETE /api/admin/users/:id`), role presets | View payments/webhooks, grant/revoke Pro (`POST /api/admin/grants`) | Full |
| `user` | None (`/admin/` blocked by `shared-shell.js`) | `GET /api/admin/banner`, `GET /api/admin/features`, `GET /api/ats/roles` (public/user) | Public config only | None | Self (`DELETE /api/profile`) | Self checkout/reconcile | None |

**Assessment for a Solo Founder**: A single `admin` role is appropriate for a solo-operated product. Granular RBAC is unnecessary overhead right now, provided the single admin role is protected by strong authentication, backend-only enforcement, and audit logging.

---

## 6. Complete Administrative Capability Master Matrix

| ID | Category | Capability | View | Modify | Delete | UI | API | Data Source | Authz | Audit Logged | Verification | Current Limitation | Action | Pri | Effort | Cost |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| AC-01 | Dashboard | View user/profile/app/report counts | Y | N | N | Y | Y | PG `users`,`userdata`,`reports` | Admin | N | Runtime | No date range or DAU/WAU/MAU | IMPROVE | P2 | M | $0 |
| AC-02 | Dashboard | View live tool usage counters | Y | N | N | Y | Y | In-memory `toolUsageCounters` | Admin | N | Runtime | Ephemeral; `tools.html` has fake fallback | IMPROVE | P2 | M | $0 |
| AC-03 | Dashboard | View recent admin activity | Y | N | N | Y | Y | In-memory `adminActivityLog` (50) | Admin | N | Runtime | Ephemeral; lost on restart | IMPROVE | P2 | S | $0 |
| AC-04 | Users | List, search & filter users | Y | N | N | Y | Y | PG `users`+`userdata` | Admin | N | Runtime | Client-side only; no sort/pagination | IMPROVE | P2 | S | $0 |
| AC-05 | Users | Inspect full user profile & apps | Y | N | N | Y | Y | PG `users`+`userdata` | Admin | Y (`admin_audit_logs`) | Code | Exposes unmasked PII & docs | RESTRICT | P1 | S | $0 |
| AC-06 | Users | Edit user profile/tier/role directly | Y | Y | N | N | Y | PG `users`+`userdata` | Admin | Partial (`logAdminActivity`) | Code | No UI; no `validateState`; tier desync | RESTRICT | P1 | S | $0 |
| AC-07 | Users | Change user tier (`.../tier`) | Y | Y | N | Y | Y | PG `users.tier` | Admin | Partial | Code | Calls missing `db.*Entitlement` methods | IMPROVE | P1 | S | $0 |
| AC-08 | Users | Change user role (`.../role`) | Y | Y | N | Y | Y | PG `users.role` | Admin | Partial | Code | No `req.method` / `readBody` limit | IMPROVE | P1 | S | $0 |
| AC-09 | Users | Suspend / reinstate user | Y | Y | N | Y | Y | PG `users.status` | Admin | Partial | Code | No `req.method` check; duplicate dead route | IMPROVE | P1 | S | $0 |
| AC-10 | Users | Delete user account | N | N | Y | Y | Y | PG `users` + tombstones | Admin | Partial | Code | Anonymizes receipts; no DB audit log | IMPROVE | P1 | S | $0 |
| AC-11 | Users | Export users CSV | Y | N | N | Y | N | Client `allUsers` array | Admin | N | UI | Exports all users; no formula-injection guard | IMPROVE | P1 | S | $0 |
| AC-12 | Support | Impersonate non-admin user | Y | Y | N | Y | Y | Signed 15m JWT | Admin + env flag | Y (`admin_audit_logs`) | Runtime (403 off) | Disabled by default; overwrites admin token | KEEP AS IS | P3 | S | $0 |
| AC-13 | Subscriptions | Grant / revoke Pro (`POST /api/admin/grants`) | Y | Y | N | Y | Y | PG `subscription_entitlements` | Admin | Y (`admin_audit_logs`) | Code | Test/Live isolated; requires reason | KEEP AS IS | P1 | - | $0 |
| AC-14 | Payments | View payments, refunds, webhooks, revenue | Y | N | N | Y | Y | PG `payments`,`refunds`,`webhook_events` | Admin | N | Runtime | No CSV export; no admin reconcile/refund | ADD | P2 | M | $0 |
| AC-15 | Analytics | View 8-step conversion funnel | Y | N | N | Y | Y | PG `analytics_events` | Admin | N | Runtime | No date range filter; no retention cohorts | IMPROVE | P2 | M | $0 |
| AC-16 | Extension | Manage portal CSS selector maps | Y | Y | N | Y | Broken | `database/portal-maps.json` | Admin | N | Runtime (404) | `POST /api/maps` missing; `+ ADD` stubbed | IMPROVE | P1 | S | $0 |
| AC-17 | Config | Toggle 5 feature flags & banner | Y | Y | N | Y | Y | In-memory `platformConfig` | Admin | Partial | Runtime | Lost on Render cold start/restart | IMPROVE | P1 | S | $0 |
| AC-18 | Config | Manage ATS role presets | Y | Y | Y | Y | Y | In-memory `platformConfig` | Admin | Partial | Code | Lost on Render restart | IMPROVE | P2 | S | $0 |
| AC-19 | CMS | Edit hero copy & maintenance mode | Y | Y | N | Y | Y | `database/platform-cms.json` | Admin | Partial | Code | Ephemeral on Render disk; no schema validation | IMPROVE | P2 | S | $0 |
| AC-20 | CMS / SEO | Edit `llms.txt` & `llms-full.txt` | Y | Y | N | Y | Y | `frontend/llms*.txt` | Admin | Partial | Code | Ephemeral on Render disk (not Netlify) | RESTRICT | P2 | S | $0 |
| AC-21 | Support | View & triage user feedback | Y | Y | N | Broken | Y | PG `feedbacks` | Admin | Y (`admin_audit_logs`) | Runtime (`SyntaxError`) | `feedback.html` broken by duplicate `const tbody` | IMPROVE | P0 | S | $0 |
| AC-22 | Support | View & resolve portal field reports | Y | Y | N | Y | Y | PG `reports` | Admin | N | Runtime | No audit log on resolve | IMPROVE | P3 | S | $0 |
| AC-23 | Security | View & unblock IP rate limits / lockouts | Y | Y | N | Y | Y | In-memory Maps | Admin | Partial | Code | Duplicated in `access.html` & `system.html` | CONSOLIDATE | P3 | S | $0 |
| AC-24 | Security | View access & role audit log | Y | N | N | Y | Y | In-memory `accessAuditLog` | Admin | N | Runtime (`[]`) | Always empty (dead caller routes) | REMOVE/FIX | P2 | S | $0 |
| AC-25 | Database | Download JSON DB backup | Y | N | N | Y | Y | Local JSON files only | Admin | Partial | Runtime | Ignores PostgreSQL; exposes unmasked PII | RESTRICT | P1 | M | $0 |
| AC-26 | System | View Node/memory/SSE health | Y | N | N | Y | Y | Process & in-memory | Admin | N | Runtime | `apiErrorLog` never populated | IMPROVE | P3 | S | $0 |

---

## 7. Dashboard & Analytics Inventory

- **Real DB-Backed Metrics (`GET /api/admin/stats`, `db.js:1384-1465`)**: `totalUsers`, `freeUsers`, `paidUsers`, `totalProfiles`, `totalApplications`, `totalReports`, `pendingReports`.
- **In-Memory Ephemeral Metrics (`GET /api/admin/tool-usage`)**: `autofill`, `resumeBuilder`, `coverLetter`, `atsChecker`, `profileSync`, `trackerSync` (`today`, `week`, `total`, `errors`), plus `pageViews` and `apiRequests` from `telemetry`. Reset on every server restart.
- **Fake / Hardcoded Elements**:
  - `tools.html:168-178`: `fallbackToolMetrics` displays fabricated numbers (`autofill: 1420`, etc.) before/when the API fails.
  - `seo.html:194-211`: 4 hardcoded `ALLOWED (200)` crawler cards.
  - `analytics.html:144`: Hardcoded `Platform Status: Healthy`.
  - `index.html:340, 348`: Hardcoded `Zero Knowledge AES-GCM` and `Production`.
- **Missing Executive Metrics**: New users today/week/month, DAU/WAU/MAU, suspended/deleted/expired counts, free-to-paid conversion rate, extension install/active counts, open feedback count on Overview.
- **Conversion Funnel (`GET /api/admin/funnel`, `analytics_events`)**: Tracks 8 whitelisted events (`landing_viewed`, `pricing_viewed`, `signup_completed`, `onboarding_completed`, `paywall_shown`, `paywall_upgrade_clicked`, `checkout_initiated`, `checkout_completed`, plus `receipt_viewed`/`receipt_downloaded`) with 60s server-side deduplication (`sync-server.js:1455`). Missing: date-range filtering, UTM/acquisition attribution, cohort retention (D1/D7/D30), extension install/pairing funnel steps.

---

## 8. User Management Capabilities

- **Implemented (`users.html` + `sync-server.js`)**: View list, client-side search (name/email/targetRole/ID), filter (tier/role/status), inspect profile drawer, change tier, change role, suspend/reinstate, delete user (anonymizes `payment_receipts` PII and records `deleted_user_tombstones`), CSV export.
- **Missing**: Server-side pagination/sorting, registration/last-activity/auth-method/email-verified/subscription-expiry/consent-version columns in the table, internal support notes on users, session revocation UI, extension disconnect, and data-export request workflow.

---

## 9. Subscription & Entitlement Controls

- **Implemented (`payments.html` + `POST /api/admin/grants`)**: View Live & Test entitlements, grant complimentary Pro (1–365 days) or revoke Pro with mandatory `reason`, isolated by `environment` (`test` vs `live`), persisted atomically in `subscription_entitlements` + `admin_audit_logs`.
- **Conflicting Sources of Truth**:
  - `POST /api/admin/users/:id/tier` (`sync-server.js:2164-2167`) calls non-existent `db.revokeUserEntitlement` / `db.grantUserEntitlement`, updating `users.tier` without updating `subscription_entitlements`.
  - `PUT /api/admin/users/:id/profile` (`2721-2726`) updates `users.tier` without updating `subscription_entitlements`.

---

## 10. Payment & Financial Controls

- **Implemented (`GET /api/admin/payments`)**: Displays Live & Test gross/net revenue (excluding `admin_grant_` rows), order/payment/refund/webhook counts, payment ledger (amount, currency, status, capture, entitlement, env), and webhook delivery log.
- **Commercial Model Preserved**: Free (`₹0`), Pro (`₹199` / 30 days, one-time prepaid, no auto-renewal).
- **Missing**: Admin payment reconciliation trigger (currently user-only `POST /api/payment/reconcile`), admin refund initiation or Razorpay deep-link, payment/revenue CSV export, date-range filtering, and checkout kill-switch in UI (currently env-var `ENABLE_PUBLIC_CHECKOUT`).
- **Gateway Integrity**: Verified that no admin endpoint can fabricate a Razorpay payment; manual Pro grants are recorded separately in `subscription_entitlements` and `admin_audit_logs`.

---

## 11. Marketing & Customer Acquisition Intelligence

- **Current State**: **Not implemented**. No UTM capture, referral links/codes, campaign attribution, or traffic-source breakdown exists in `analytics_events` or the admin panel.

---

## 12. Browser Extension & Portal Management

- **Extension Management**: **Missing**. Admins cannot view installed extension versions, active extension users, pairing success rates, or minimum-version notices.
- **Portal Management (`portal-maps.html`)**: Can view `GET /api/maps` and test regexes client-side, **but saving fails (`POST /api/maps` returns `404`)**, `+ ADD NEW PORTAL` is an `alert()` stub, `urlPattern` is hardcoded for only 4 portals in HTML (`portal-maps.html:416-420`), and the page is orphaned from the main admin nav.

---

## 13. Product Configuration & Feature Flags

- **Implemented (`content.html`)**: 5 feature toggles (`autofill`, `resumeBuilder`, `coverLetter`, `atsChecker`, `tracker`), announcement banner, and ATS role presets.
- **Limitation**: Stored in in-memory `platformConfig` (`sync-server.js:490-550`), so all changes vanish on Render restart/cold start. Also, `content.html` flags are only read client-side (`GET /api/admin/features`) and are not enforced server-side on API routes like `/api/resume/generate`.

---

## 14. CMS & Content Management

- **Implemented (`cms.html`, `seo.html`)**: Edit hero copy/metrics, emergency maintenance mode toggle/message (`database/platform-cms.json`), and `frontend/llms.txt` / `frontend/llms-full.txt`.
- **Architectural Flaw**: `cms.html` writes to Render's ephemeral local filesystem (`database/platform-cms.json`), and `seo.html` writes to Render's `frontend/llms*.txt`, **whereas the public frontend is hosted on Netlify** (`netlify.toml`). Changes to `llms.txt` on Render do not update Netlify's static `llms.txt`. No draft/publish workflow, versioning, or rollback exists.

---

## 15. Customer Support & Communication

- **Feedback Triage (`feedback.html` + `/api/admin/feedback`)**: Backend supports category/status/date/screenshot/search filters, internal notes, and `admin_audit_logs`, **but `feedback.html` is completely broken** due to duplicate `const tbody` (`279, 304`).
- **Portal Issue Monitor (`reports.html`)**: Works for viewing and resolving broken-selector reports.
- **Email (`email-service.js`)**: Uses Resend REST API when `RESEND_API_KEY` is set; otherwise returns `{ ok: false, disabled: true }`. Bug at `sync-server.js:3635-3637` passes `result.receipt?.receiptNumber` (instead of `receiptId`) and `result.expiresAt` (instead of `result.subscription?.expiresAt`). No admin email log, retry queue, or in-app user notification UI exists.

---

## 16. Legal, Consent & Privacy Administration

- **Implemented (`legal-config.js`, `db.js`)**: Policy versions (`TERMS_VERSION`, `PRIVACY_VERSION`, `CHECKOUT_TERMS_VERSION` = `2026-11-26`), `user_legal_acceptances` and `deleted_user_tombstones` tables, plus self-service `GET /api/profile/export` and `DELETE /api/profile`.
- **Missing in Admin UI**: Admins cannot view `user_legal_acceptances`, consent versions, or `deleted_user_tombstones`, nor manage grievance tickets separately from general feedback.

---

## 17. Database & Infrastructure Management

- **Implemented (`system.html`)**: Node version, platform, uptime, RSS/heap memory, active SSE client count, rate-limit/lockout view, and `GET /api/admin/database/backup`.
- **Critical Gap**: `db.getDatabaseBackup()` (`db.js:1515-1540`) **only reads JSON fallback files** and returns empty/incomplete data when PostgreSQL is active. Meanwhile, `apiErrorLog` is never populated (`logApiError` is never called).

---

## 18. Security Monitoring & Incident Controls

- **Implemented**: IP rate-limit watchlist, account lockout view/unlock (`access.html`, `system.html`), user suspension (`users.html`), maintenance mode (`cms.html`), and feature flags (`content.html`).
- **Broken/Missing**: `GET /api/admin/access-log` is always empty; no visibility into failed admin logins, webhook signature failures, or upload rejections in the admin UI.

---

## 19. Administrative Audit Logs

- **Two Disconnected Systems**:
  1. **Persistent PG `admin_audit_logs`** (`db.recordAdminAuditLog`): Recorded only for `admin_impersonate_user`, `admin_profile_viewed`, `admin_grant_pro`, `admin_revoke_pro`, `admin_feedback_updated`, and `controlled_live_checkout_authorized`. Displayed only in `payments.html` (last 50 rows).
  2. **Ephemeral `adminActivityLog`** (`logAdminActivity`): In-memory array of 50 strings displayed on `index.html`, lost on restart.
- **Missing Audit Trail**: `DELETE /api/admin/users/:id`, `/tier`, `/role`, `/suspend`, `/reinstate`, `POST /api/admin/cms`, `POST /api/admin/features`, `POST /api/admin/banner`, `GET /api/admin/database/backup`, and `POST /api/admin/issues/:id/resolve` do **not** write to persistent `admin_audit_logs`.

---

## 20. Reporting & Data Export

- **Existing Exports**:
  1. `users.html` `exportUsersCSV()` — client-side CSV of all users (lacks formula-injection sanitization for leading `=`, `+`, `-`, `@`).
  2. `GET /api/admin/database/backup` — JSON dump of local JSON files (not PG).
- **Missing**: Revenue/payment CSV export, audit log export, feedback export, and export audit logging.

---

## 21. Automation & Resource Management

- **Timers (`sync-server.js`)**: 10-minute map sweep (`452-480`), 60-second daily/weekly counter reset (`580-588`), 25-second SSE keepalive (`2087-2094`).
- **Cold-Start / Render Free-Tier Impact**: No `render.yaml` or external cron jobs; Render spins down on inactivity, wiping in-memory `platformConfig`, `toolUsageCounters`, `adminActivityLog`, and rate-limit maps. No admin visibility into Supabase storage size, Render bandwidth, or Resend daily email quota (must be checked in provider dashboards).

---

## 22. Admin UI/UX Assessment

- **Strengths**: Consistent dark glassmorphic theme, clear status badges, slide-out user inspection drawer, and toast feedback in `admin-shell.js`.
- **Weaknesses**:
  - `admin-shell.js` defines 12 horizontal links with no mobile drawer; `cms.html`, `seo.html`, `system.html`, `portal-maps.html`, and `users.html` tables lack mobile breakpoints.
  - Duplicate rate-limit UI across `access.html` and `system.html`.
  - Function shadowing (`renderAdminNav`, `showToast`) across `shared-shell.js`, `admin-shell.js`, and `portal-maps.html`.

---

## 23. Administrative Endpoint Authorization Matrix

| Endpoint | Method | Authz | Rate Limit | Validation | Persistent Audit (`admin_audit_logs`) | Status |
|---|---|---|---|---|---|---|
| `/api/admin/banner` | `GET` | Public | Global IP | - | No | Working |
| `/api/admin/features` | `GET` | Public | Global IP | - | No | Working |
| `/api/admin/login` | `POST` | Password + `role=admin` | `5/min` IP + lockout | Email/pass required | No (`logAdminActivity` only) | Working |
| `/api/admin/stats` | `GET` | `role=admin` | `30/min` user | - | No | Working |
| `/api/admin/activity-log` | `GET` | `role=admin` | `30/min` user | - | No | Working (ephemeral) |
| `/api/admin/users` | `GET` | `role=admin` | `30/min` user | - | No | Working |
| `/api/admin/users/:id/tier` | `ANY` | `role=admin` | `30/min` user | Tier enum; **no method/size check** | No | Partial (entitlement desync) |
| `/api/admin/users/:id/role` | `ANY` | `role=admin` | `30/min` user | Role enum; **no method/size check** | No | Partial |
| `/api/admin/users/:id/status` | `ANY` | `role=admin` | `30/min` user | **No enum/method/size check** | No | Partial |
| `/api/admin/users/:id/suspend` | `ANY` | `role=admin` | `30/min` user | **No method check** | No | Working |
| `/api/admin/users/:id/reinstate` | `ANY` | `role=admin` | `30/min` user | **No method check** | No | Working |
| `/api/admin/users/:id` | `DELETE` | `role=admin` | `30/min` user | - | No | Working |
| `/api/admin/users/:id/profile` | `GET` | `role=admin` | `30/min` user | - | Yes | Working (exposes full PII) |
| `/api/admin/users/:id/profile` | `PUT` | `role=admin` | `30/min` user | `readBody` 256KB; no `validateState` | No | Partial (no UI) |
| `/api/admin/users/:id/impersonate` | `POST` | `role=admin` + env | `30/min` user | Reason >=10 chars, non-admin | Yes | Working (gated off) |
| `/api/admin/payments` | `GET` | `role=admin` | `30/min` user | Optional `env` | No | Working |
| `/api/admin/grants` | `POST` | `role=admin` | `30/min` user | `userId`, `reason`, `days` 1–365 | Yes | Working |
| `/api/admin/funnel` | `GET` | `role=admin` | `30/min` user | Optional `env` | No | Working |
| `/api/admin/feedback` | `GET` | `role=admin` | `30/min` user | Filters validated | No | Working |
| `/api/admin/feedback/:id/update` | `POST/PATCH` | `role=admin` | `30/min` user | Status enum, notes <=2000 | Yes | Working |
| `/api/admin/cms` | `GET/POST` | `role=admin` | `30/min` user | `readBody` 64KB; no schema check | No | Working (local JSON) |
| `/api/admin/llms-config` | `GET/POST` | `role=admin` | `30/min` user | `readBody` 128KB | No | Working (Render local only) |
| `/api/admin/database/backup` | `GET` | `role=admin` | `30/min` user | - | No | Broken for PG |
| `/api/admin/system/health` | `GET` | `role=admin` | `30/min` user | - | No | Working |
| `/api/admin/access-log` | `GET` | `role=admin` | `30/min` user | - | No | Broken (always `[]`) |
| `/api/admin/issues` & `/resolve` | `GET/POST` | `role=admin` | `30/min` user | - | No | Working |
| `/api/admin/rate-limits` & `/unblock` | `GET/POST` | `role=admin` | `30/min` user | `readBody` 4KB | No | Working |
| `/api/admin/banner`, `/features`, `/role-presets` | `POST/DELETE` | `role=admin` | `30/min` user | Key/length checks | No | Ephemeral |
| `/api/maps` | `POST` | `role=admin` | `30/min` user | - | - | **Broken (`404`)** |

---

## 24. Excessive & Dangerous Administrative Powers

1. **`GET /api/admin/users/:id/profile` & `PUT /api/admin/users/:id/profile`**: Grants unmasked read/write access to candidate PII (DOB, address, family names, salary, uploaded docs) without user consent.
2. **`GET /api/admin/database/backup`**: Downloads unmasked JSON user records without persistent audit logging.
3. **`admin-shell.js` `verifyAdminAccess` (`163-186`)**: Still contains client-side `localStorage.jxa_role` / `admin@jobxapply.app` fallback logic (currently shadowed by `shared-shell.js`, but unsafe if `admin-shell.js` is used standalone).

---

## 25. Broken, Incomplete & Misleading Functionality Summary

- **Broken**: `feedback.html` (`SyntaxError` duplicate `const tbody`); `login.html` (blocked by `shared-shell.js` `requireAuth()`); `POST /api/maps` (`404`); `GET /api/admin/access-log` (always `[]`); `GET /api/admin/database/backup` (does not export PG).
- **Incomplete**: `/api/admin/users/:id/tier` & `PUT .../profile` (do not sync `subscription_entitlements`); `portal-maps.html` (`+ ADD NEW PORTAL` stubbed); `email-service.js` receipt call (`receiptNumber` vs `receiptId`, `expiresAt` vs `subscription.expiresAt`).
- **Misleading**: `tools.html` `fallbackToolMetrics` fake numbers; `seo.html` hardcoded crawler statuses; `analytics.html` hardcoded `Healthy`; `index.html` hardcoded `Zero Knowledge AES-GCM` / `Production`.

---

## 26–30. Missing Capabilities & Prioritized Roadmap (Zero-Cost)

| Priority | Action | Item | Benefit | Effort |
|---|---|---|---|---|
| **P0** | **FIX** | Remove duplicate `const tbody` in `feedback.html:304` | Restores entire support/feedback triage UI | S |
| **P0** | **FIX** | Exempt `admin/login.html` from `shared-shell.js` `requireAuth()` auto-redirect | Restores password-based admin login page | S |
| **P1** | **FIX** | Fix `/tier` & `PUT .../profile` to sync `subscription_entitlements` | Eliminates Free/Pro source-of-truth split | S |
| **P1** | **FIX** | Implement `POST /api/maps` (or persist maps in PG) & fix `portal-maps.html` nav | Makes portal selector editor functional | S |
| **P1** | **IMPROVE** | Persist `platformConfig` (`banner`, `featureFlags`, `rolePresets`) & CMS in PG | Survives Render restarts/cold starts | M |
| **P1** | **IMPROVE** | Add `req.method` + `readBody` checks on `/tier`, `/role`, `/status`, `/suspend`, `/reinstate` and log all destructive actions to `admin_audit_logs` | Closes validation & audit gaps | S |
| **P1** | **RESTRICT** | Remove `PUT .../profile` PII overwrite, restrict `GET .../profile` to redacted metadata, and fix/remove JSON-only `/database/backup` | Least-privilege privacy compliance | S |
| **P1** | **IMPROVE** | Fix `sync-server.js:3635-3637` receipt email fields (`receiptId`, `subscription.expiresAt`) | Ensures accurate Pro activation emails | S |
| **P2** | **IMPROVE** | Remove fake `fallbackToolMetrics` in `tools.html`, hardcoded crawler cards in `seo.html`, and `Healthy` in `analytics.html` | Prevents operator decisions on fake data | S |
| **P2** | **ADD** | Date-range filter & payment/audit CSV export (with formula-injection escaping) in `payments.html` & `analytics.html` | Enables daily revenue/funnel reporting | M |
| **P2** | **ADD** | Admin-triggered `POST /api/admin/payments/reconcile` for stuck orders | Helps solo owner resolve support tickets | S |
| **P3** | **CONSOLIDATE** | Merge `access.html` and `system.html` rate-limit UIs; unify `renderAdminNav` & `admin-shell.js` auth/logout | Reduces maintenance & removes dead code | S |

---

## 31. Category-Wise Capability Scorecard

*Scoring Methodology: Each category is scored out of 10 based on actual working end-to-end backend+UI implementation, data accuracy, persistence across restarts, authorization/audit completeness, and practical solo-founder usefulness. Intentionally excluded dangerous powers (e.g., arbitrary SQL execution) are not penalized.*

| Category | Impl | Verified | Partial | Missing | Broken | Security / Integrity Concerns | Score / 10 |
|---|---|---|---|---|---|---|---|
| Executive Dashboard | 4 | 3 | 1 | 5 | 0 | Static labels; in-memory tool counters | **5.5** |
| User Management | 7 | 3 | 3 | 4 | 0 | Tier/entitlement desync; missing method/size checks; PII exposure | **6.0** |
| Subscription Management | 4 | 2 | 2 | 2 | 0 | `POST /grants` solid; `/tier` broken sync | **6.5** |
| Payment Management | 4 | 3 | 0 | 4 | 0 | Accurate Live/Test ledger; lacks CSV export & admin reconcile | **7.0** |
| Revenue Intelligence | 2 | 1 | 1 | 5 | 0 | Gross/net split exists; no date filter or repurchase rate | **4.5** |
| Product Analytics | 2 | 2 | 0 | 3 | 0 | Real 8-step PG funnel; no date filter | **6.0** |
| Customer Acquisition | 0 | 0 | 0 | 5 | 0 | No UTM/referral tracking | **0.0** |
| User Retention Analytics | 0 | 0 | 0 | 5 | 0 | No DAU/WAU/MAU or cohorts | **0.0** |
| Extension Management | 0 | 0 | 0 | 5 | 0 | No version/pairing telemetry | **0.0** |
| Portal Management | 1 | 0 | 1 | 2 | 1 | `POST /api/maps` 404; orphaned; stubbed Add | **2.5** |
| Feature Configuration | 3 | 2 | 1 | 2 | 0 | In-memory only (lost on Render restart); client-only flags | **4.5** |
| Content Management (CMS) | 3 | 1 | 2 | 3 | 0 | Local disk only; `llms.txt` disconnected from Netlify | **4.0** |
| Customer Support | 2 | 1 | 0 | 3 | 1 | `feedback.html` broken (`SyntaxError`); `reports.html` works | **3.5** |
| Communication / Email | 1 | 0 | 1 | 4 | 0 | Receipt email field mismatch; no admin email log | **3.0** |
| Legal & Privacy Admin | 1 | 1 | 0 | 4 | 0 | Backend tables exist; no admin UI for consent/tombstones | **3.0** |
| Database Management | 1 | 0 | 0 | 2 | 1 | Backup reads JSON files only, ignoring PG | **2.0** |
| Infrastructure Monitoring | 2 | 2 | 0 | 3 | 0 | Basic Node/SSE health works; `apiErrorLog` empty | **5.0** |
| Security Monitoring | 3 | 2 | 0 | 3 | 1 | Rate-limit unblock works; `access-log` always empty | **5.0** |
| Admin Authorization | 3 | 2 | 1 | 0 | 1 | Backend gate solid; `login.html` blocked by `shared-shell.js` | **6.0** |
| Audit Logging | 2 | 1 | 1 | 2 | 0 | Persistent `admin_audit_logs` partial; `adminActivityLog` ephemeral | **5.0** |
| Reporting & Exports | 1 | 0 | 1 | 4 | 0 | User CSV lacks formula guard; no financial/audit export | **3.0** |
| Automation & Ops | 2 | 1 | 1 | 4 | 0 | In-memory sweeps only; no persistent cron | **3.5** |
| Resource Management | 0 | 0 | 0 | 4 | 0 | No free-tier quota dashboard | **1.0** |
| Admin UI/UX | 10 | 8 | 2 | 2 | 1 | Clean dark theme; mobile breakpoints & nav consistency missing | **5.5** |

---

## 32. Zero-Cost vs. Potentially Paid Improvements

All P0–P3 fixes above can be implemented at **$0 external cost** using existing PostgreSQL, Node.js, Netlify, and Resend free tiers. Paid tools (e.g., Sentry, Datadog, Mixpanel) are **not required** at this stage.

---

## 33. Runtime Verification Evidence (Local Synthetic Data Only)

1. **Inline `<script>` Parse Check (`vm.Script` across all 14 `frontend/admin/*.html` files)**:
   - `13 / 14` parsed cleanly (`OK`).
   - `feedback.html`: **FAIL** — `Identifier 'tbody' has already been declared` (`lines 279, 304`).
2. **Local Synthetic HTTP Server Verification (`backend/sync-server.js`, isolated `JOBXAPPLY_DATA_DIR`, `DATABASE_URL=""`)**:
   - `GET /api/admin/banner` (public) → `HTTP 200`
   - `GET /api/admin/features` (public) → `HTTP 200`
   - `GET /api/admin/stats` (unauthenticated) → `HTTP 401`
   - `GET /api/admin/stats` (non-admin user JWT) → `HTTP 403`
   - `GET /api/admin/stats` (synthetic admin JWT) → `HTTP 200`
   - `GET /api/admin/users` (admin) → `HTTP 200`
   - `GET /api/admin/access-log` (admin) → `HTTP 200 {"ok":true,"log":[]}`
   - `GET /api/admin/issues` (admin) → `HTTP 200 {"ok":true,"fieldReports":[],"apiErrors":[]}`
   - `GET /api/admin/payments` (admin) → `HTTP 200`
   - `GET /api/admin/funnel` (admin) → `HTTP 200`
   - `GET /api/admin/feedback` (admin) → `HTTP 200`
   - `GET /api/admin/system/health` (admin) → `HTTP 200`
   - `GET /api/admin/database/backup` (admin) → `HTTP 200` (JSON-store snapshot only)
   - `POST /api/maps` (admin) → `HTTP 404 {"ok":false,"error":"Not found"}`
   - `POST /api/admin/users/usr_1/impersonate` (admin, env flag unset) → `HTTP 403`

---

## 34. Exact Source Files Inspected

- `frontend/admin/index.html`, `cms.html`, `seo.html`, `users.html`, `payments.html`, `tools.html`, `content.html`, `access.html`, `reports.html`, `feedback.html`, `system.html`, `analytics.html`, `portal-maps.html`, `login.html`, `admin-shell.js`
- `frontend/shared-shell.js`
- `backend/sync-server.js`, `db.js`, `auth-handler.js`, `payment-service.js`, `entitlement-service.js`, `email-service.js`, `plan-catalog.js`, `legal-config.js`
- `netlify.toml`

---

## 35. Final Conclusion

JobXApply already has a substantial administrative backend and UI surface suited to a solo founder, including solid Razorpay Test/Live isolation, a working PG conversion funnel, and an audited manual Pro grant workflow. However, **before relying on the admin panel for daily operations or public launch**, the owner should approve fixing the two P0 blockers (`feedback.html` `SyntaxError` and `login.html` redirect loop) and the P1 reliability/consistency defects (`POST /api/maps` 404, `/tier` entitlement desync, PG persistence for feature flags/CMS, removal of fake fallback metrics in `tools.html`, and restricting PII exposure in `PUT .../profile` and `/database/backup`).
