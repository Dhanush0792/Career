# JobXApply — Final Legal, Privacy, Consent & Commercial Compliance Report

**Date:** 26–27 November 2026  
**Policy / Terms Version:** `2026-11-26-v3.0` (Checkout Terms: `2026-11-26-v1.0`)  
**Scope:** Full-stack compliance implementation, real PostgreSQL 16 verification, Gitleaks reconciliation, extension packaging integrity, and regression verification across `frontend/`, `backend/`, `extension/`, and `scripts/`.  
**Budget Spent:** ₹0 (Zero external services, registrations, or paid tools added).

---

## 1. Executive Summary & Release Decisions

All technical, consent, account deletion, financial privacy, analytics opt-in, extension packaging, and checkout versioning gaps identified in `docs/JOBXAPPLY_LEGAL_PRIVACY_COMPLIANCE_AUDIT.md` have been implemented and verified across **8 automated test suites (295/295 assertions passing)**, including **real PostgreSQL 16** migration and integration verification.

| Release Gate | Decision | Conditions / Remaining Blockers |
| :--- | :--- | :--- |
| **1. Public Free Beta (Web App)** | **CONDITIONAL GO** | Deploy with `ENFORCE_LEGAL_ACCEPTANCE=true` and `SUPABASE_SERVICE_ROLE_KEY` set on Render; run `db.js` schema/FK migration on Supabase PG; confirm owner approval of interim operator disclosure (`missionhousehq@gmail.com`) and verify Google Cloud OAuth Consent Screen URLs. |
| **2. Microsoft Edge Add-ons Publication** | **CONDITIONAL GO** | Extension ZIP rebuilt (`sha256=2e77197cce8aa2dc0bf958408ea1b57eda2dd6630be1e80be6d5e34975edc5c5`) with `gecko` removed and all 18 runtime files included; `privacy-terms.html#extension-privacy` published. Owner must submit Partner Center listing with matching `<all_urls>` justification and privacy URL. |
| **3. Chrome Web Store Publication** | **DEFERRED** | Deferred per owner roadmap; requires separate Chrome Web Store Limited Use / Single Purpose review when scheduled. |
| **4. Paid Commercial Launch (Razorpay Live Mode)** | **NO-GO / BLOCKED** | `ENABLE_PUBLIC_CHECKOUT` remains `false`. Blocked until owner provides `LEGAL_ADDRESS`, `LEGAL_SUPPORT_PHONE`, `LEGAL_SUPPORT_HOURS`, `LEGAL_GOVERNING_CITY`, completes Razorpay Live KYC & website verification, and obtains CA/legal review on GST/tax obligations. |

---

## 2. All 64 Original Audit Requirements & Final Statuses

The 64 requirements span the 30 compliance domains audited in `docs/JOBXAPPLY_LEGAL_PRIVACY_COMPLIANCE_AUDIT.md` (61 applicable across those domains + 3 deferred/non-applicable international/CWS items = 64).

| # | Domain & Requirement | Classification | Official Source / Provision | Effective Date | Applicability | Final Status | Verification Evidence | Owner / Pro Review |
|---:|---|---|---|---|---|---|---|---|
| 1 | Legal operator name disclosure | Payment-Provider & Statutory (CPA E-Commerce) | https://consumeraffairs.gov.in/ (E-Commerce Rules r.5) | Active | Mandatory for Paid; Recommended for Beta | **OWNER DECISION REQUIRED** | `legal-config.js` (`LEGAL_OPERATOR_NAME` env) | Owner to confirm name |
| 2 | Indian physical correspondence address | Payment-Provider (Razorpay) & E-Commerce Rules | https://razorpay.com/terms/ ; https://consumeraffairs.gov.in/ | Active | Mandatory for Paid Launch | **OWNER DECISION REQUIRED** | `missingOwnerDisclosures` includes `LEGAL_ADDRESS` | Owner to supply address |
| 3 | Support phone & support hours | Payment-Provider (Razorpay) | https://razorpay.com/terms/ | Active | Mandatory for Paid Launch | **OWNER DECISION REQUIRED** | `missingOwnerDisclosures` includes `LEGAL_SUPPORT_PHONE`, `LEGAL_SUPPORT_HOURS` | Owner to supply phone/hours |
| 4 | Privacy Policy published & no-auth accessible | Statutory (IT Act / SPDI r.4) & Platform | https://www.indiacode.nic.in/ (IT SPDI Rules 2011) | 2011 (Active) | Mandatory | **VERIFIED PASS** | `frontend/privacy-terms.html` v3.0 | — |
| 5 | Terms of Service published & no-auth accessible | Statutory (Contract Act) & Razorpay | https://www.indiacode.nic.in/ (Indian Contract Act 1872) | 1872 (Active) | Mandatory | **VERIFIED PASS** | `frontend/privacy-terms.html#tab-terms` v3.0 | — |
| 6 | Grievance contact email & SLA notice | Statutory (IT Rules / E-Commerce Rules) | https://consumeraffairs.gov.in/ | Active | Mandatory | **VERIFIED PASS** (email) / **PARTIAL** (named officer) | `missionhousehq@gmail.com` in `privacy-terms.html` & `legal-config.js` | Owner to confirm Grievance Officer name |
| 7 | DPDP Act lawful purpose & clear notice | Future / Phased Statutory | https://www.meity.gov.in/ (DPDP Act 2023 s.4–5; DPDP Rules 2025) | Phased (consent/erasure/breach phased to May 2027) | Applicable in India | **VERIFIED PASS** (local & PG) | `onboarding.html`, `privacy-terms.html` v3.0, `pg-legal-integration-test.js` | Track MeitY commencement dates |
| 8 | DPDP verifiable consent & withdrawal | Future / Phased Statutory | https://www.meity.gov.in/ (DPDP Act s.6) | Phased | Applicable | **VERIFIED PASS** | `POST /api/legal/accept`, `POST /api/legal/consent`, `settings.html` Card 05 | — |
| 9 | Data principal right of erasure (account deletion) | Future Statutory & Platform | https://www.meity.gov.in/ (DPDP Act s.12) | Phased | Applicable | **VERIFIED PASS** | `DELETE /api/profile` + `settings.html` Danger Zone | Owner: verify `SUPABASE_SERVICE_ROLE_KEY` in prod |
| 10 | IT Act s.43A reasonable security practices | Currently Enforceable Statutory | https://www.indiacode.nic.in/ (IT Act s.43A) | Active | Mandatory | **VERIFIED PASS** | TLS, PBKDF2/WebCrypto optional sync, RLS in `db.js`, `test-suite.js` | — |
| 11 | Consumer Protection Act 2019 non-waivable rights | Currently Enforceable Statutory | https://consumeraffairs.gov.in/ (CPA 2019) | Active | Mandatory | **VERIFIED PASS** | `privacy-terms.html` Terms Sec 06 | — |
| 12 | Dark Patterns Guidelines compliance | Currently Enforceable Statutory | https://consumeraffairs.gov.in/ (Dark Patterns 2023) | 30 Nov 2023 | Mandatory | **VERIFIED PASS** | Unchecked checkboxes, no auto-renewal, explicit `DELETE` | — |
| 13 | Google-only auth disclosed accurately | Privacy Accuracy | `privacy-terms.html` vs `auth.html` | Active | Mandatory | **VERIFIED PASS** | `privacy-terms.html` v3.0 Sec 01; legacy auth `410` | — |
| 14 | Optional vs provider-managed encryption accuracy | Privacy Accuracy & CPA | `privacy-terms.html` Sec 03 | Active | Mandatory | **VERIFIED PASS** | Clarified optional client-side AES-GCM vs TLS/PG rest | — |
| 15 | Feedback & screenshot storage disclosed | Privacy Accuracy | `privacy-terms.html` Sec 01; `contact.html` | Active | Mandatory | **VERIFIED PASS** | Disclosed in `privacy-terms.html` & `contact.html` warning | — |
| 16 | Admin access & impersonation disabled by default | Privacy Accuracy & Security | `sync-server.js` | Active | Mandatory | **VERIFIED PASS** | `POST /api/admin/users/:id/impersonate` returns `403` | — |
| 17 | Governing law (India) & jurisdiction | Statutory / Contractual | Indian Contract Act 1872 | Active | Mandatory | **PARTIAL** | India governing law in Terms; city pending `LEGAL_GOVERNING_CITY` | Owner to set city |
| 18 | No employment / ATS outcome guarantee | Consumer Protection | CPA 2019 | Active | Mandatory | **VERIFIED PASS** | `privacy-terms.html` Terms Sec 06 | — |
| 19 | Third-party job portal independence & human review | Contractual / Acceptable Use | `privacy-terms.html` Terms | Active | Mandatory | **VERIFIED PASS** | Disclosed in Terms Sec 03 & 06 | — |
| 20 | Google OAuth minimal identity scopes (`openid`, `email`, `profile`) | Platform Policy | https://developers.google.com/terms/api-services-user-data-policy | Active | Mandatory | **VERIFIED PASS** | `auth.html` OAuth scopes; no Gmail/Drive scopes | — |
| 21 | Pre-OAuth notice before Google login | Platform Best Practice | `auth.html` | Active | Recommended | **VERIFIED PASS** | Pre-OAuth notice in `auth.html` | — |
| 22 | Google Cloud OAuth Consent Screen URLs | Platform Policy | https://developers.google.com/terms/api-services-user-data-policy | Active | Mandatory | **BLOCKED (External Console)** | Cannot inspect Google Cloud Console from repo | Owner to verify in GCP Console |
| 23 | Mandatory post-OAuth legal acceptance gate | Statutory & Platform | Contract Act s.10; DPDP s.6 | Active | Mandatory | **VERIFIED PASS** | `onboarding.html` + `ENFORCE_LEGAL_ACCEPTANCE` gates | — |
| 24 | Granular separation of mandatory vs optional consent | Dark Patterns & DPDP | Dark Patterns 2023; DPDP s.6 | Active | Mandatory | **VERIFIED PASS** | Separate `chk-age-18`, `chk-legal-required`, `chk-analytics-opt` | — |
| 25 | Server-side consent audit trail (`user_legal_acceptances`) | Evidentiary / DPDP | `backend/db.js` | Active | Mandatory | **VERIFIED PASS** | Verified in PG 16 (`pg-legal-integration-test.js`) | — |
| 26 | Data minimization in profile fields | Privacy Engineering | DPDP s.4–5 | Active | Recommended | **VERIFIED PASS** | Optional profile fields; no mandatory sensitive fields | — |
| 27 | Sensitive/demographic field caution | Privacy Engineering | IT SPDI Rules 2011 | Active | Recommended | **VERIFIED PASS** | Optional only | — |
| 28 | 18+ age eligibility & self-declaration | Statutory (Contract Act s.11 / DPDP s.9) | https://www.indiacode.nic.in/ | Active | Mandatory | **VERIFIED PASS** (for Contract Act); **LEGAL REVIEW** (if minors access under DPDP) | `chk-age-18` + `ageConfirmed18Plus` backend check | Note: self-declaration is not universal DPDP/COPPA proof |
| 29 | Children's privacy policy section | Statutory | DPDP s.9 | Phased | Mandatory | **VERIFIED PASS** | `privacy-terms.html` Sec 06 | — |
| 30 | Browser storage (`jxa_*`) & Supabase storage disclosure | Transparency | `privacy-terms.html#tab-cookies` | Active | Recommended | **VERIFIED PASS** | Updated list including `jxa_analytics_opt_out` | — |
| 31 | No third-party advertising cookies | Privacy | `privacy-terms.html` | Active | Mandatory | **VERIFIED PASS** | Verified in `frontend/` & `analytics.js` | — |
| 32 | Explicit opt-in for nonessential analytics | Privacy / Best Practice | `analytics.js`, `sync-server.js` | Active | Policy Choice | **VERIFIED PASS** | Requires `jxa_analytics_opt_out === '0'` + `analyticsOptIn` | — |
| 33 | DNT / GPC & strict metadata allowlist | Privacy Engineering | `analytics.js`, `sync-server.js` | Active | Mandatory | **VERIFIED PASS** | `ALLOWED_META_KEYS` + `sanitizeAnalyticsMetadata` | — |
| 34 | JSON data export right | Data Rights | `GET /api/profile/export` | Active | Recommended | **VERIFIED PASS** | Verified in `test-suite.js` | — |
| 35 | Profile edit & local data clear | Data Rights | `profile-setup.html`, `settings.html` | Active | Recommended | **VERIFIED PASS** | `settings.html` Danger Zone | — |
| 36 | Permanent account deletion UI & API | Statutory & Platform | `settings.html`, `DELETE /api/profile` | Active | Mandatory | **VERIFIED PASS** | Typed `DELETE` + PG transaction + 503 if prod auth key missing | — |
| 37 | Deleted account tombstone & stale JWT rejection | Security & Erasure Integrity | `deleted_user_tombstones`, `getRequestUser` | Active | Mandatory | **VERIFIED PASS** | Verified in PG 16 (`pg-legal-integration-test.js`) | — |
| 38 | Financial records preserved via `ON DELETE SET NULL` | Accounting & Tax Compliance | `db.js` FK migration | Active | Mandatory | **VERIFIED PASS** | PG 16 `confdeltype = 'n'` verified | — |
| 39 | Receipt PII & nested `snapshot` JSONB scrubbed on deletion | Privacy & Erasure | `db.js` `deleteUser()` | Active | Mandatory | **VERIFIED PASS** | Verified in PG 16 (`pg-legal-integration-test.js`) | — |
| 40 | Explicit Data Retention Schedule published | Transparency | `privacy-terms.html#data-retention` | Active | Mandatory | **VERIFIED PASS** | Published in v3.0 | — |
| 41 | Third-party sub-processor list (Supabase, Render, Netlify, Razorpay, Google) | Transparency | `privacy-terms.html` Sec 07 | Active | Mandatory | **VERIFIED PASS** | Published in v3.0 | Owner: accept Supabase DPA |
| 42 | Inactive Resend mailer omitted from active claims | Accuracy | `backend/email-service.js` | Active | Mandatory | **VERIFIED PASS** | Not claimed active in v3.0 | — |
| 43 | International data transfer notice | Transparency | `privacy-terms.html` Sec 07 | Active | Recommended | **VERIFIED PASS** | Cloud hosting providers disclosed | — |
| 44 | Microsoft Edge `<all_urls>` host permission justification | Marketplace Policy | https://learn.microsoft.com/en-us/microsoft-edge/extensions-chromium/store-policies/developer-policies | Active | Mandatory for Edge | **VERIFIED PASS** | `privacy-terms.html#extension-privacy` | Owner: copy into Edge Partner Center |
| 45 | Dedicated Browser Extension Privacy Disclosure | Marketplace Policy | Edge & Chrome Store Policies | Active | Mandatory for Edge | **VERIFIED PASS** | `privacy-terms.html#extension-privacy` | — |
| 46 | Chromium manifest hygiene (remove `gecko`, deterministic ZIP) | Marketplace Policy | `extension/manifest.json`, `scripts/package-extension.js` | Active | Mandatory for Edge | **VERIFIED PASS** | `gecko` removed; 18 runtime files packaged | — |
| 47 | Chrome Web Store Limited Use & Single Purpose | Marketplace Policy | https://developer.chrome.com/docs/webstore/program-policies/ | Active | **DEFERRED** | **DEFERRED** | Deferred per owner scope | Revisit before CWS |
| 48 | Chrome Web Store external listing & verification | Marketplace Policy | Chrome Web Store | Active | **DEFERRED** | **DEFERRED** | — | — |
| 49 | Third-party portal compliance & no mass-spamming | Acceptable Use | `privacy-terms.html` Terms | Active | Mandatory | **VERIFIED PASS** | Disclosed in Terms | — |
| 50 | Razorpay server-side pricing & webhook verification | Payment Security | `payment-service.js` | Active | Mandatory | **VERIFIED PASS** | `payment-test-suite.js` (41/41) | — |
| 51 | Razorpay public checkout disabled until launch | Risk Control | `ENABLE_PUBLIC_CHECKOUT=false` | Active | Mandatory | **VERIFIED PASS** | Verified in `payment-service.js` | — |
| 52 | Razorpay Merchant KYC & Live Website Verification | Payment-Provider | https://razorpay.com/terms/ | Active | Mandatory for Paid | **BLOCKED** | Requires owner address, phone, KYC | Owner action |
| 53 | Digital delivery & instant activation disclosure | Razorpay & E-Commerce | `privacy-terms.html#tab-storage` | Active | Mandatory for Paid | **VERIFIED PASS** | Published in v3.0 | — |
| 54 | Refund policy (5–7 days, original mode, no auto-renewal) | Razorpay & Consumer Law | `privacy-terms.html#tab-storage` | Active | Mandatory | **VERIFIED PASS** | Published in v3.0 | — |
| 55 | Checkout confirmation checkbox & server versioning | Consumer Protection & Audit | `shared-shell.js`, `pricing.html`, `payment_orders` | Active | Mandatory | **VERIFIED PASS** | `checkoutTermsVersion` persisted on order | — |
| 56 | CERT-In 6h incident reporting & 180-day log awareness | Statutory | https://www.cert-in.org.in/ (28 Apr 2022 Directions) | 27 Jun 2022 | Conditional | **PARTIAL** | Audit logs in DB; ops runbook/log retention on Render/Supabase | Owner ops SOP |
| 57 | Security vulnerability disclosure contact | Security Best Practice | `privacy-terms.html` | Active | Recommended | **VERIFIED PASS** | `missionhousehq@gmail.com` in Sec 04 | — |
| 58 | Contact page privacy notice (no passwords/OTPs/cards) | Privacy Hygiene | `frontend/contact.html` | Active | Recommended | **VERIFIED PASS** | Notice added below submit button | — |
| 59 | User ownership of resume/profile IP | IP / Terms | `privacy-terms.html` Terms | Active | Recommended | **VERIFIED PASS** | Published in v3.0 | — |
| 60 | Open-source licence attributions (`MIT`/`ISC`/`BSD`/`Apache-2.0`) | Licence Hygiene | `privacy-terms.html` | Active | Recommended | **VERIFIED PASS** | Published in v3.0 | — |
| 61 | Remove unsupported `"AI"` & `"50+ portals"` marketing claims | Consumer Protection (CPA Misleading Ads) | `index.html`, `auth.html` | Active | Mandatory | **VERIFIED PASS** | Updated titles, meta tags, and auth subtitle | — |
| 62 | Policy effective date (`26 November 2026`) & version (`v3.0`) | Legal Versioning | `privacy-terms.html`, `legal-config.js` | Active | Mandatory | **VERIFIED PASS** | `2026-11-26-v3.0` | — |
| 63 | GST registration / turnover threshold assessment | Conditional Statutory | https://www.cbic.gov.in/ (CGST Act) | Active | Conditional on Paid | **LEGAL / ACCOUNTING REVIEW REQUIRED** | No fake GSTIN invented | CA review before Paid |
| 64 | International privacy applicability (GDPR / UK GDPR / CCPA) | Conditional Statutory | GDPR Art.3; CCPA | Active | Conditional (if EU/UK/CA users targeted or monitored) | **PARTIAL / CONDITIONAL** | Not auto-dismissed; explicit opt-in analytics, DNT/GPC, deletion & export already implemented | Legal review if marketing outside India |

---

## 3. Reconciliation of All 11 Gitleaks Findings

`gitleaks dir .` reported **11** findings (`exit 1`), `gitleaks git .` reported **10** findings (`exit 1`), and `scripts/secret-scan.js` reported **0** unexpected secrets because `scripts/secret-scan.js` intentionally excludes gitignored `.env` files, public Supabase `anon` keys, and test placeholder secrets. **Zero genuine production secrets are exposed in tracked source or release ZIPs.**

| # | Rule | File Path | Line | Category | Git Status | In Git History? | In Public Release Artifacts? | Classification | Remediation & Rotation |
|---:|---|---|---:|---|---|---|---|---|---|
| 1 | `generic-api-key` | `backend/legal-compliance-test-suite.js` | 92 | Test Razorpay key secret | Untracked | No | No | Synthetic test fixture | None (or `.gitleaksignore`). No rotation. |
| 2 | `generic-api-key` | `backend/monetization-test-suite.js` | 91 | Test Razorpay key secret | Tracked | Yes (`3e5c3f8c`) | No | Synthetic test fixture | None. No rotation. |
| 3 | `generic-api-key` | `backend/adversarial-security-suite.js` | 16 | Test JWT secret | Untracked | No | No | Synthetic test fixture | None. No rotation. |
| 4 | `generic-api-key` | `backend/.env` | 4 | `JWT_SECRET` (local env) | Untracked & **Gitignored** | No | No | Legitimate local secret | Keep gitignored; never commit. No rotation needed. |
| 5 | `generic-api-key` | `backend/.env` | 24 | `RAZORPAY_KEY_SECRET` (local test env) | Untracked & **Gitignored** | No | No | Legitimate local test secret | Keep gitignored; never commit. No rotation needed. |
| 6 | `jwt` | `frontend/auth-callback.html` | 65 | Supabase `anon` key (`role=anon`) | Tracked | Yes (`346bbdf3`) | Yes (public web) | False positive (public client anon key under RLS) | None required. No rotation. |
| 7 | `jwt` | `frontend/auth.html` | 332 | Supabase `anon` key (`role=anon`) | Tracked | Yes (`8c1a26e4`) | Yes (public web) | False positive (public client anon key under RLS) | None required. No rotation. |
| 8 | `generic-api-key` | `SECURITY_AUDIT_REPORT.md` | 393 | Truncated `SUPABASE_ANON_KEY` doc snippet | Tracked | Yes (`e451b672`) | No | False positive (39-char doc snippet) | None. No rotation. |
| 9 | `generic-api-key` | `SECURITY_AUDIT_REPORT.md` | 681 | Truncated `SUPABASE_ANON_KEY` doc snippet | Tracked | Yes (`e451b672`) | No | False positive (39-char doc snippet) | None. No rotation. |
| 10 | `jwt` | `backend/sync-server.js` | 756 | Supabase `anon` key (`role=anon`) | Tracked | Yes (`7fd871c2`) | No | False positive (public client anon key) | None. No rotation. |
| 11 | `jwt` | `frontend/shared-shell.js` | 130 | Supabase `anon` key (`role=anon`) | Tracked | Yes (`6e14a5c2`) | Yes (public web) | False positive (public client anon key) | None. No rotation. |

*Note on `gitleaks git .` finding #2 (`scripts/submit-indexnow.js:9`, commit `20ef320c`): historical IndexNow verification key reference (IndexNow keys are public domain-verification tokens, not auth credentials).*

---

## 4. Real PostgreSQL 16 Legal Integration Results

Tested against an isolated temporary **PostgreSQL 16** cluster (`initdb` + `postgres.exe` on port `55432`, completely separate from production Supabase, stopped and deleted immediately after completion):
- **SQL Bug Caught & Fixed During PG Testing:** `db.updateAnalyticsConsent` originally failed on PostgreSQL (`42804: column "withdrawn_at" is of type bigint but expression is of type text`) in `CASE WHEN $1 = FALSE THEN $2 ELSE NULL END`. Fixed with explicit `$2::bigint` / `NULL::bigint` casts in `backend/db.js`.
- **`backend/pg-legal-integration-test.js`:** **11 / 11 PASSED** (`exit 0`):
  - `user_legal_acceptances` and `deleted_user_tombstones` created with RLS enabled (`relrowsecurity = true`).
  - Legacy `ON DELETE CASCADE` foreign keys on `payment_orders`, `payments`, `refunds`, `payment_receipts` migrated cleanly to `ON DELETE SET NULL` (`confdeltype = 'n'`).
  - `checkout_terms_version` and `checkout_accepted_at` columns added on `payment_orders`.
  - Concurrent legal acceptance upserts, analytics consent grant/withdrawal, cross-user isolation, concurrent `deleteUser`, financial record preservation with `user_id = NULL` + receipt PII/`snapshot` JSONB scrubbing, and stale JWT `401` rejection all verified on PG 16.
- **`backend/pg-integration-test.js`:** **11 / 11 PASSED** (`exit 0`).

---

## 5. Account Deletion & Financial Record Privacy Verification

- **Deletion Workflow (`DELETE /api/profile` & `db.deleteUser`):**
  - Requires typed `DELETE` confirmation (`settings.html`) / `confirm: 'DELETE'` or `X-Confirm-Delete: DELETE`.
  - In `production` (or `REQUIRE_EXTERNAL_AUTH_DELETION=true`), missing `SUPABASE_SERVICE_ROLE_KEY` returns `503 EXTERNAL_AUTH_DELETION_UNAVAILABLE` so deletion is never reported complete if external auth deletion cannot run.
  - Revokes presented bearer token, deletes user profile/applications/feedback/legal acceptance rows in a PostgreSQL transaction, writes `deleted_user_tombstones`, and clears `localStorage` + `sessionStorage` in browser.
  - **Fresh Future Signup vs Stale Token:** Stale JWTs carrying the deleted `sub` are rejected (`401`) via `isUserDeleted`. A fresh Google signup creates a new Supabase `sub` and can onboard cleanly.
  - **Backups Caveat:** Managed Supabase/PostgreSQL point-in-time backups age out per provider retention schedules and are not retroactively edited.
- **Financial Record Privacy (`payment_orders`, `payments`, `refunds`, `payment_receipts`):**
  - `ON DELETE SET NULL` alone is **not** full anonymization: `payment_orders`, `payments`, `refunds`, and `payment_receipts` retain **pseudonymous** gateway transaction IDs (`razorpay_order_id`, `razorpay_payment_id`, `razorpay_refund_id`), amounts, currency, status, and timestamps for legitimate accounting, tax, and chargeback reconciliation.
  - `payment_receipts` explicitly nulls `customer_name`, `customer_email`, and strips `customerName`, `customerEmail`, `userEmail`, `email`, `name`, `phone`, `contact`, `customer` from `snapshot` JSONB in both PostgreSQL and in-memory store.

---

## 6. Analytics Consent, Legal Enforcement & Checkout Versioning

- **Analytics Consent (`frontend/assets/js/analytics.js`, `sync-server.js`):**
  - Changed to **strict explicit opt-in** (`localStorage.getItem('jxa_analytics_opt_out') === '0'`) plus DNT/GPC checks. First-time anonymous visitors and users without a stored preference do **not** emit nonessential analytics.
  - `sanitizeMetadata` uses a strict key allowlist (`ALLOWED_META_KEYS`).
  - `POST /api/analytics/event` skips recording for authenticated users when `ENFORCE_LEGAL_ACCEPTANCE=true`/`production` and `analyticsOptIn !== true`.
- **Legal Acceptance Enforcement (`sync-server.js`, `onboarding.html`):**
  - Enforced `LEGAL_ACCEPTANCE_REQUIRED` (`403`) on `POST /api/profile`, `POST /api/tracker`, `POST /api/usage/autofill/authorize`, `POST /api/create-order`, and authenticated calls to `POST /api/ats/analyze`, `POST /api/resume/generate`, and `POST /api/cover-letter/generate`.
  - Preserved access to `/api/legal/*`, `DELETE /api/profile`, `GET /api/profile/export`, `POST /api/feedback`, and anonymous public tools.
  - Separated `chk-age-18` (18+ confirmation), `chk-legal-required` (Terms & Privacy), and `chk-analytics-opt` (optional analytics) in `onboarding.html`.
- **Checkout Legal Versioning (`sync-server.js`, `payment-service.js`, `db.js`):**
  - `POST /api/create-order` requires `checkoutAccepted === true`, passes server-authoritative `checkoutTermsVersion` (`2026-11-26-v1.0`) and `checkoutAcceptedAt` into `payment_orders`, and returns them in the API response. `ENABLE_PUBLIC_CHECKOUT` remains `false`.

---

## 7. Extension Release Artifact Integrity

Inspection of the ZIP rebuilt by `scripts/package-extension.js` revealed that `icon.png`, `jd-extractor.js`, `sidepanel.css`, and several ES-module files referenced by `manifest.json`/`sidepanel.html` were missing from `ALLOWLIST_FILES`. Updated `scripts/package-extension.js` to include all 18 runtime files while excluding `manifest.dev.json` and `test-verifier.js`.
- **Rebuilt Artifacts:** `frontend/jobxapply-extension.zip`, `backend/jobxapply-extension.zip`, `backend/jobxapply-edge-extension.zip`
- **Deterministic SHA-256 (all 3 ZIPs):** `2e77197cce8aa2dc0bf958408ea1b57eda2dd6630be1e80be6d5e34975edc5c5`
- **Verified:** `externally_connectable` = `["https://jobxapply.netlify.app/*"]`, no `gecko` key, `gitleaks dir frontend/jobxapply-extension.zip` = 0 leaks.

---

## 8. Regression & Compliance Verification Results (After Final Edits)

| Suite | Command | Total | Passed | Failed | Exit Code |
|---|---|---:|---:|---:|---:|
| Legal & Consent Compliance | `node backend\legal-compliance-test-suite.js` | 31 | 31 | 0 | 0 |
| Monetization & Quota | `node backend\monetization-test-suite.js` | 32 | 32 | 0 | 0 |
| Payment & Entitlement | `node backend\payment-test-suite.js` | 41 | 41 | 0 | 0 |
| Feedback & Issue Inbox | `node backend\feedback-test-suite.js` | 11 | 11 | 0 | 0 |
| Core Backend & Security | `node backend\test-suite.js` | 54 | 54 | 0 | 0 |
| Extension Verifier | `node extension\test-verifier.js` | 104 | 104 | 0 | 0 |
| Real PG 16 Legal & FK Migration | `node backend\pg-legal-integration-test.js` | 11 | 11 | 0 | 0 |
| Real PG 16 Integration | `node backend\pg-integration-test.js` | 11 | 11 | 0 | 0 |
| **Total** | — | **295** | **295** | **0** | **0** |

*Note on 54 vs 56 in `backend/test-suite.js`:* `test-suite.js` contains 56 `logTest(` text occurrences — 1 is the helper declaration `function logTest(` and 1 is in the top-level `catch (err)` error handler, leaving exactly **54** executed test assertions. Zero tests were removed or weakened.

---

## 9. Files Modified / Added in Legal Compliance & Closure Work

- **Created:** `backend/legal-config.js`, `backend/legal-compliance-test-suite.js`, `backend/pg-legal-integration-test.js`
- **Modified:** `backend/db.js`, `backend/sync-server.js`, `backend/payment-service.js`, `frontend/privacy-terms.html`, `frontend/onboarding.html`, `frontend/settings.html`, `frontend/auth.html`, `frontend/contact.html`, `frontend/pricing.html`, `frontend/shared-shell.js`, `frontend/assets/js/analytics.js`, `frontend/index.html`, `extension/manifest.json`, `scripts/package-extension.js`, `frontend/jobxapply-extension.zip`, `backend/jobxapply-extension.zip`, `backend/jobxapply-edge-extension.zip`, `docs/JOBXAPPLY_FINAL_LEGAL_COMPLIANCE_REPORT.md`

---

## 10. Production Configuration Instructions (Owner Action)

1. **Free Beta / Render Backend Environment Variables:**
   - Set `ENFORCE_LEGAL_ACCEPTANCE=true`
   - Set `SUPABASE_SERVICE_ROLE_KEY=<your-service-role-key>` (backend-only; never expose in frontend/extension)
   - Keep `ENABLE_PUBLIC_CHECKOUT=false` and `ENABLE_ADMIN_IMPERSONATION=false`
2. **Commercial Launch (Additional Env Vars Required Before Enabling Paid Checkout):**
   - Set `LEGAL_OPERATOR_NAME`, `LEGAL_BUSINESS_STRUCTURE`, `LEGAL_ADDRESS`, `LEGAL_SUPPORT_PHONE`, `LEGAL_SUPPORT_HOURS`, `LEGAL_GOVERNING_CITY`, `LEGAL_GRIEVANCE_NAME`
   - Update `frontend/privacy-terms.html` and `frontend/contact.html` to display the confirmed operator details, complete Razorpay Live KYC & CA GST review, and only then set `ENABLE_PUBLIC_CHECKOUT=true`.
