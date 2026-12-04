# JobXApply — User Acquisition Attribution & Admin Growth Analytics Implementation Report

**Date:** November 27, 2026  
**Project Root:** `D:\Projects\CareerBridge`  
**Status:** Implemented & Locally Verified (PostgreSQL 16 + HTTP API + Headless Microsoft Edge E2E); Production Deployment & Live Supabase Verification Pending Owner Approval

---

## 1. Executive Summary

A complete, privacy-conscious **User Acquisition Attribution & Admin Growth Analytics** system has been implemented across the onboarding flow, first-party UTM/referrer capture layer, backend APIs, PostgreSQL schema, account export/deletion workflows, and the admin console (`frontend/admin/acquisition.html`).

- **Implemented & Locally Verified:** Onboarding Question 4 (*"How did you hear about us?"*) with all 19 stable identifiers, optional 150-character `"Other"` field, skip support, refresh/interrupted-session draft persistence, privacy-gated first-touch UTM/referrer capture (respecting DNT, `Sec-GPC`, and `analyticsOptIn`), PostgreSQL `user_acquisition` schema with RLS and `REVOKE ALL`, admin-only `/api/admin/acquisition` and CSV export (`/api/admin/exports?type=acquisition&format=csv`), and the responsive Admin Acquisition dashboard.
- **Production Verification Pending:** Live Supabase `anon`/`authenticated` privilege verification, production database migration execution, and live deployment (strictly withheld per deployment restrictions).

---

## 2. Features Implemented

### 2.1 Onboarding Question (*"How did you hear about us?"*)
- Added as **Question 4 of 4** (final onboarding question) in `frontend/onboarding.html`.
- Displays supporting text: *"Help us understand how you discovered JobXApply. Your answer is optional and never affects your plan or features."*
- Implements all 19 exact single-selection options with `role="radiogroup"` / `role="radio"`, `aria-checked`, keyboard arrow/Enter/Space navigation, clear `.selected` state, **no preselection**, and a **"Skip for now"** button (`responseStatus: "skipped"`).
- Selecting **Other** (`other`) reveals an optional text input capped at **150 characters** with a live character counter (`0 / 150`) and instruction not to enter personal names.
- Preserves onboarding stage, question index, and answers across page refreshes and interrupted sessions in `sessionStorage` / `localStorage` (`jxa_onboarding_draft_<email>`), and checks `/api/profile` on load so returning users with `onboardingCompleted: true` are redirected directly to `dashboard.html`.

### 2.2 Automatic First-Touch UTM & Referrer Attribution
- Implemented in `frontend/assets/js/attribution.js` and loaded on `frontend/index.html`, `frontend/auth.html`, and `frontend/onboarding.html`.
- Captures `utm_source`, `utm_medium`, `utm_campaign`, `utm_content`, and `document.referrer` hostname **only** when DNT (`navigator.doNotTrack === "1"`), GPC (`navigator.globalPrivacyControl === true`), and `jxa_analytics_opt_out === "1"` are not active.
- Strips paths, query strings, and OAuth/internal hostnames (`accounts.google.com`, `oauth2.googleapis.com`, `supabase.co`, `jobxapply.app`, `jobxapply.com`, `localhost`, `127.0.0.1`), and preserves first-touch data in `localStorage` (`jxa_first_touch_attr`) across the Google OAuth redirect.
- Backend `backend/db.js` (`recordUserAcquisition`) preserves first-touch `observed_source`, `utm_*`, and `referrer_domain` using `COALESCE(user_acquisition.<col>, EXCLUDED.<col>)` so subsequent logins never overwrite initial discovery attribution.

### 2.3 Admin Acquisition Dashboard (`frontend/admin/acquisition.html`)
- Added **Acquisition** (`acquisition.html`) to `ADMIN_NAV_GROUPS` under **Business** in `frontend/admin/admin-shell.js`.
- Protected by `verifyAdminAccess(...)` (server-verified `admin` role) and `enforceAdminPreRenderGate()`.
- Displays KPI summary cards, 6 responsive SVG/HTML visualizations (Registrations by Source, Share by Category, Daily/Weekly/Monthly UTC Trends, Source Performance Comparison, AI Platform Breakdown, Registration → Activation → Paid Funnel), Self-Reported vs. Observed comparison table, UTM Campaign breakdown table, and paginated/sortable Source Performance Table with **Aggregated CSV Export**.
- Displays explicit empty states when 0 users match active filters; never populates mock numbers.

---

## 3. Modified and Created Files

### Created Files
- `backend/acquisition.js` — Authoritative 19-source allowlist, category mappings, OAuth/internal domain exclusions, XSS/UTM sanitizers, and referrer classifier.
- `frontend/assets/js/attribution.js` — Privacy-respecting first-touch UTM & referrer domain capture helper.
- `frontend/admin/acquisition.html` — Admin Acquisition & Growth Analytics dashboard.
- `backend/acquisition-test-suite.js` — 24-check unit + live HTTP API + security + privacy test suite.
- `backend/pg-acquisition-test.js` — 12-check real PostgreSQL 16 integration, RLS, payment/refund aggregation, and cascade deletion suite.
- `docs/JOBXAPPLY_USER_ACQUISITION_IMPLEMENTATION_REPORT.md` — This report.

### Modified Files
- `backend/db.js` — Added `user_acquisition` DDL, indexes, RLS, `REVOKE ALL`, `getUserAcquisition`, `recordUserAcquisition`, `getAdminAcquisitionAnalytics`, and non-PG test store cleanup in `deleteUser`.
- `backend/sync-server.js` — Added `GET /api/acquisition`, `POST /api/acquisition`, `GET /api/admin/acquisition`, `type=acquisition` in `GET /api/admin/exports`, and included `acquisition` in `GET /api/profile/export`.
- `frontend/onboarding.html` — Added Question 4, 19 radio options, `"Other"` 150-char field, skip flow, draft persistence, and `/api/acquisition` submission.
- `frontend/auth.html` & `frontend/index.html` — Loaded `assets/js/attribution.js` for first-touch UTM/referrer capture.
- `frontend/privacy-terms.html` — Documented `jxa_first_touch_attr` and onboarding acquisition collection purpose.
- `frontend/admin/admin-shell.js` — Added `{ file: "acquisition.html", label: "Acquisition" }` to `ADMIN_NAV_GROUPS`.

---

## 4. Database Schema and Migration Changes

Idempotent migration added in `backend/db.js` (`initSchema`):
```sql
CREATE TABLE IF NOT EXISTS user_acquisition (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  reported_source VARCHAR(64),
  reported_source_details TEXT,
  response_status VARCHAR(24) NOT NULL DEFAULT 'unanswered',
  observed_source VARCHAR(64),
  utm_source VARCHAR(80),
  utm_medium VARCHAR(80),
  utm_campaign VARCHAR(120),
  utm_content VARCHAR(120),
  referrer_domain VARCHAR(255),
  recorded_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL,
  attribution_schema_version INTEGER NOT NULL DEFAULT 1
);
```
- Indexes: `idx_user_acq_reported`, `idx_user_acq_observed`, `idx_user_acq_status`, `idx_user_acq_recorded`, `idx_user_acq_utm`.
- Security: `ALTER TABLE user_acquisition ENABLE ROW LEVEL SECURITY;` and `REVOKE ALL ON TABLE ... user_acquisition FROM anon, authenticated, PUBLIC;`.
- Historical users without a `user_acquisition` row are automatically classified as `unknown` (*Unknown / Historical*).
- In `NODE_ENV === "production"`, `getUserAcquisition`, `recordUserAcquisition`, and `getAdminAcquisitionAnalytics` fail closed if PostgreSQL is unavailable (no silent JSON fallback).

---

## 5. New and Modified API Endpoints

| Method & Path | Auth | Purpose |
|---|---|---|
| `GET /api/acquisition` | Authenticated User | Returns the caller's own `user_acquisition` record (derived from verified JWT `activeUser.id`). |
| `POST /api/acquisition` | Authenticated User | Validates allowlisted `reportedSource`, `responseStatus` (`answered`/`skipped`), sanitized `reportedSourceDetails` (<= 150 chars), and stores `observedAttribution` only when `analyticsOptIn === true` and neither `DNT: 1` nor `Sec-GPC: 1` is set. Rate-limited (30/min) & body-capped (4 KB). |
| `GET /api/profile/export` | Authenticated User | Includes `acquisition` alongside `user`, `profile`, and `applications`. |
| `DELETE /api/profile` | Authenticated User | Permanently deletes `user_acquisition` via `ON DELETE CASCADE` (PG) and memory store cleanup. |
| `GET /api/admin/acquisition` | Admin Only (`403` non-admin) | Returns filtered, sorted, paginated acquisition KPIs, trends, funnel, comparison matrix, campaigns, and source table. |
| `GET /api/admin/exports?type=acquisition&format=csv` | Admin Only (`403` non-admin) | Exports aggregated non-PII source performance CSV with formula-injection protection (`'` prefix for `= + - @ \t \r`). |

---

## 6. Browser Evidence & Screenshots

Executed end-to-end in headless **Microsoft Edge** against `http://localhost:3000` (frontend) and `http://localhost:8787` (backend):

- **UTM Capture (`index.html?utm_source=reddit&utm_campaign=launch_test`):** Verified `jxa_first_touch_attr` captured `{ utmSource: "reddit", utmCampaign: "launch_test" }` in `localStorage`.
- **Onboarding Question 4 (`onboarding.html`):**
  - Verified all 19 radio options rendered with 0 preselected, `"Skip for now"` visible, `"Other"` optional input (`12 / 150` counter), and full restoration at Question 4 after `page.reload()`.
  - Desktop (`1280x800`): `C:\Users\Desktop\.gemini\antigravity\brain\1adcd744-1be8-44e5-930f-274f50d20add\onboarding_q4_desktop.png`
  - Mobile (`390x844`, `scrollWidth <= innerWidth` verified): `C:\Users\Desktop\.gemini\antigravity\brain\1adcd744-1be8-44e5-930f-274f50d20add\onboarding_q4_mobile.png`
- **Admin Acquisition Dashboard (`admin/acquisition.html`):**
  - Verified `k-reg = 1`, `Other` row rendered in Source Performance Table, `7d` filter applied cleanly, zero JS/page errors.
  - Desktop (`1280x800`): `C:\Users\Desktop\.gemini\antigravity\brain\1adcd744-1be8-44e5-930f-274f50d20add\admin_acquisition_desktop.png`
  - Mobile (`390x844`, `scrollWidth <= innerWidth` verified): `C:\Users\Desktop\.gemini\antigravity\brain\1adcd744-1be8-44e5-930f-274f50d20add\admin_acquisition_mobile.png`

---

## 7. Metric Definitions, Formulas & Filter Verification

- **Timezone & Cohort:** All date filters (`today`, `yesterday`, `7d`, `30d`, `90d`, `all`, `custom`) evaluate `users.created_at` in **UTC** for non-admin accounts (`role != 'admin'`).
- **Survey Response Rate:** `answeredCount / totalRegistrations × 100`.
- **Activation:** Users with ≥ 1 meaningful product action (`resume_builder_used`, `cover_letter_tool_used`, `ats_checker_used`, `first_autofill_succeeded`, `autofill_succeeded`, or `usage_counters.used_count > 0`). Simple login is **not** counted as activation.
- **Current Pro vs. Historical Paid Conversion:**
  - `proUsers` = active entitlements in `subscription_entitlements` (or `tier === 'pro'`), including complimentary admin grants.
  - `payingUsers` = unique users with ≥ 1 verified `payments` row (`payment_status = 'captured'`). Complimentary Pro grants (`admin_grant_*`) are excluded from `payingUsers` and revenue.
- **Revenue:** `grossRevenueInr` = sum of captured `payments.amount / 100`; `refundsInr` = sum of `refunds.amount / 100` (`refund_status IN ('processed','confirmed')`); `netRevenueInr = max(0, grossRevenueInr - refundsInr)`.
- **Filters Verified:** Date range (`today`, `all`, `7d`), category (`ai_platform`), attribution mode, sorting, and pagination verified in `pg-acquisition-test.js` and Edge E2E.

---

## 8. Security & Privacy Controls

- **Authorization & IDOR Prevention:** `userId` is always derived from verified JWT `activeUser.id` (client-supplied `userId` ignored). `/api/admin/acquisition` and `/api/admin/exports` enforce admin role (`403` for non-admin, `401` for unauthenticated).
- **XSS, SQLi & CSV Injection:** `reported_source_details` strips HTML tags and caps at 150 chars; UTM values strip control/HTML chars; all PG queries are parameterized; CSV export prefixes `= + - @ \t \r` with `'`.
- **Consent, DNT & GPC:** `POST /api/acquisition` refuses to store `observedAttribution` if `analyticsOptIn !== true` or `DNT: 1` or `Sec-GPC: 1` is present.
- **Zero PII in Admin Dashboard:** Only aggregated source/category/campaign metrics are returned; no user emails, names, resumes, or contact details are exposed.

---

## 9. Test Results

| Suite | Scope | Result |
|---|---|---|
| `backend/acquisition-test-suite.js` | Allowlist (19 options), OAuth/internal exclusions, IDOR, DNT/GPC, consent refusal, XSS/SQLi, export, deletion | **24 / 24 passed** |
| `backend/pg-acquisition-test.js` | Real PG 16 schema, RLS, empty DB, historical Unknown, grant vs paid, refunds, date/category filters, cascade delete | **12 / 12 passed** |
| `verify_acq_edge.mjs` (Microsoft Edge) | UTM capture, onboarding Q4 (19 options, Other 150-char, reload restore), mobile overflow, admin dashboard | **4 / 4 steps passed, 0 page errors** |
| `test/sec-verification.js` | Security regression suite | **14 / 14 passed** |
| `backend/test-suite.js` | Core backend & auth regression suite | **54 / 54 passed** |
| `backend/adversarial-security-suite.js` | Adversarial security regression suite | **22 / 23 passed, 0 failed, 1 N/A** |
| `backend/legal-compliance-test-suite.js` | Legal consent, tombstones & deletion regression suite | **31 / 31 passed** |
| `backend/pg-integration-test.js` | Real PG 16 core integration | **11 / 11 passed** |
| `backend/pg-legal-integration-test.js` | Real PG 16 legal & FK migration | **11 / 11 passed** |
| `scripts/secret-scan.js` | Workspace + Git history + extension ZIP secret scan | **0 unexpected secrets** |

---

## 10. Remaining Limitations, Owner Actions & Release Readiness

- **Limitations:** Client-side first-touch UTM/referrer capture uses `localStorage` (`jxa_first_touch_attr`); if a user clears site storage or switches browsers before completing Google OAuth, UTM/referrer will not carry over (self-reported Question 4 still captures attribution).
- **Owner Actions Required Before Production Launch:**
  1. Deploy updated backend & frontend after review (Render / Netlify).
  2. Run `initSchema()` on production PostgreSQL (automatic on backend boot) and verify `user_acquisition` RLS & `REVOKE ALL FROM anon, authenticated, PUBLIC` in the Supabase SQL Editor.
  3. Verify one live Google OAuth new-user onboarding flow and admin dashboard load in production.
- **Antigravity Actions:** Complete (`db.js`, `acquisition.js`, `sync-server.js`, `attribution.js`, `onboarding.html`, `admin/acquisition.html`, `admin-shell.js`, `privacy-terms.html`, tests, Edge E2E, and this report).
- **Release Readiness:** **Ready for Owner Review & Staged Production Deployment.**
