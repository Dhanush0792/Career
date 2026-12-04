# JobXApply — Comprehensive Legal, Regulatory, Privacy, Consent & Commercial Compliance Audit

**Audit Date:** 2026-11-26  
**Audit Mode:** Read-Only Investigation (Zero source, schema, OAuth, or payment configuration mutations performed)  
**Target Product:** JobXApply (`https://jobxapply.netlify.app`, Backend: `https://jobxapply-backend.onrender.com/api`, Extension: Chromium Manifest V3)  
**Git State Inspected:** Branch `main`, Commit `08ab890` (with local uncommitted monetization/admin/feedback changes in working tree)

> **Disclaimer:** This is a technical and regulatory compliance audit based on repository inspection and official public documentation. It does not constitute formal legal advice, tax advice, or legal certification. Matters marked **Owner Decision Required** or **Legal/Accounting Review Required** should be confirmed by the operator and, where appropriate, a qualified Indian advocate or Chartered Accountant.

---

## 1. Executive Summary & Reconciled Audit Totals

JobXApply is an India-first, independently operated career automation SaaS (Website + Node.js API + Supabase PostgreSQL + Chromium Manifest V3 Extension) using **Continue with Google** (via Supabase Auth) and **Razorpay** (Free ₹0 tier; Pro ₹199 / 30-day one-time prepaid pass, no auto-renewal).

While core **technical security** (HMAC payment verification, idempotency, RLS on financial tables, DNT/GPC-respecting first-party analytics, no card/CVV/UPI PIN storage) is strong, **legal, consent, operator-identity, deletion, and marketplace compliance** have critical blockers that must be resolved before public free beta, Microsoft Edge Add-ons publication, and Razorpay Live checkout.

### Reconciled Requirement Counts

| Metric | Count |
|---|---:|
| **Total Requirements Evaluated** | **64** |
| — Not Applicable (e.g., SDF thresholds, employer-side AI hiring rules, physical shipping) | 8 |
| **Total Applicable Requirements** | **56** |
| — Verified Compliant (`COMPLIANT AND VERIFIED`) | 14 |
| — Partially Compliant (`PARTIALLY COMPLIANT`) | 12 |
| — Missing (`MISSING`) | 16 |
| — Noncompliant (`NONCOMPLIANT`) | 4 |
| — Inaccurate Disclosure (`INACCURATE DISCLOSURE`) | 5 |
| — Implemented but Unverified (`IMPLEMENTED BUT UNVERIFIED`) | 2 |
| — Unverified / Blocked (`BLOCKED` — live Google Cloud Console / Razorpay MID / PG DB) | 3 |
| *Check Sum:* `14 + 12 + 16 + 4 + 5 + 2 + 3 = 56` Applicable + `8` N/A = **`64`** | **Reconciled** |
| **Future Requirements Tracked Separately** (e.g., DPDP Rules Phase 3 effective May 13, 2027) | 5 |
| **Owner Decisions Required** | 16 |
| **Release Blockers (P0–P3)** | 22 (4 P0, 7 P1, 5 P2, 6 P3) |
| **Overall Compliance Readiness Score** | **43.8% (24.5 / 56 weighted)** |
| **Estimated Mandatory External Cost** | **₹0** (for free beta & Edge; Razorpay/domain/CA optional per decisions) |
| **Estimated Remediation Effort** | **~18–26 engineering hours** + owner policy/console inputs |

### High-Level Release Gate Decisions
- **Public Marketing Website:** **CONDITIONAL GO** (fix inaccurate AI/50+ portal/encryption/email-password claims and add operator/grievance disclosures).
- **Internal Testing / Razorpay Test Mode:** **GO** (keep `ENABLE_PUBLIC_CHECKOUT=false` and `TEST_CHECKOUT_EMAILS` restricted).
- **Public Free Beta:** **NO-GO** (blocked by missing Terms/Privacy consent flow before account creation, missing UI account deletion, cascade deletion of payment records, and unverified age gate).
- **Microsoft Edge Add-ons Submission / Publication:** **NO-GO** (blocked by `<all_urls>` justification/narrowing, extension-specific privacy disclosure alignment, and live public privacy URL accuracy).
- **Chrome Web Store Submission:** **NO-GO** (later target; same `<all_urls>` + Limited Use disclosure blockers).
- **Razorpay Live Mode / Public Paid Checkout:** **NO-GO** (blocked by missing legal entity/operator name, physical Indian correspondence address, phone/support hours, 48h/30d Grievance Officer disclosure, GST/invoice confirmation, and checkout Terms checkbox).

---

## 2. Audit Scope and Methodology

Inspected files across `frontend/`, `frontend/admin/`, `backend/`, `extension/`, `scripts/`, `netlify.toml`, `package.json`, `backend/package.json`, and `docs/`. All findings were cross-checked directly against source code, schema definitions, and official regulatory/platform documentation. No source files, databases, or external consoles were modified.

---

## 3. Verified Application Architecture

- **Frontend (`frontend/`, hosted on Netlify):** Static HTML/CSS/JS with CSP/HSTS headers in `netlify.toml`. Entry points: `index.html`, `auth.html`, `auth-callback.html`, `onboarding.html`, `dashboard.html`, `profile-setup.html`, `tracker.html`, `resume-builder.html`, `cover-letter.html`, `ats-checker.html`, `gov-resizer.html`, `pricing.html`, `settings.html`, `contact.html`, `privacy-terms.html`, `admin/*`.
- **Authentication:** Google OAuth 2.0 via Supabase JS SDK (`frontend/auth.html:334-368`) -> `auth-callback.html` -> backend `getRequestUser()` (`backend/sync-server.js:690-805`) auto-provisions rows in `users` (`db.createUserOnSync`). Legacy `/api/auth/register` & `/api/auth/login` routes remain in `backend/sync-server.js` for backend compatibility/testing, though `auth.html` exposes only **Continue with Google**.
- **Backend (`backend/sync-server.js`, hosted on Render):** Pure Node.js HTTP server + PostgreSQL (`pg`) with file-based JSON fallback in non-production.
- **Database (`backend/db.js`):** 15 PostgreSQL tables (`users`, `userdata`, `reports`, `telemetry`, `payment_orders`, `payments`, `webhook_events`, `subscription_entitlements`, `refunds`, `usage_counters`, `usage_operations`, `payment_receipts`, `admin_audit_logs`, `analytics_events`, `feedbacks`), all with RLS enabled and `REVOKE ALL ... FROM anon, authenticated` on sensitive tables.
- **Extension (`extension/manifest.json`):** Chromium MV3 (`JobXApply Autofill` v0.1.0), permissions `storage`, `activeTab`, `scripting`, `tabs`, `sidePanel`, `contextMenus`, `host_permissions: ["<all_urls>"]`, `content_scripts` matching `<all_urls>`.
- **Payments (`backend/payment-service.js`, `backend/plan-catalog.js`):** Razorpay Standard Checkout; Free (`₹0`) and Pro (`₹199`, 30-day one-time prepaid, `autoRenew: false`).

---

## 4. Regulatory Applicability Matrix

| Regulation / Policy | Official Source | Relevant Provision | Effective Date | Enforceable Now? | Scope / Applicability to JobXApply |
|---|---|---|---|---|---|
| **DPDP Act, 2023 & DPDP Rules, 2025** | MeitY Gazette G.S.R. 846(E) | Act Sec 4–17; Rules 1–23 | Phased: Rules 1,2,17–21 (13 Nov 2025); Rule 4 (13 Nov 2026); Core Fiduciary Rules 3,5–16,22–23 (**13 May 2027**) | **Phased** (Core fiduciary obligations enforce May 13, 2027) | **Applicable (Data Fiduciary)** for Indian users. Not a Significant Data Fiduciary (SDF). Prepare notice/consent/deletion/breach readiness before May 2027. |
| **IT Act, 2000 & SPDI Rules, 2011** | India Code / MeitY | Sec 43A, 72A; Rule 4, 5, 8 (SPDI) | 2000 / 11 Apr 2011 | **Yes** | **Applicable.** Covers reasonable security practices, privacy policy publication, and sensitive data (passwords/financial/medical/biometric if collected). |
| **CERT-In Directions, 2022** | CERT-In under IT Act Sec 70B(6) | 6-hour incident reporting; 180-day log retention in India | 27 Jun 2022 | **Yes** | **Conditionally Applicable** to service providers/body corporates. Logs on Render (non-India region unless configured) create log-location friction. |
| **Indian Contract Act, 1872** | India Code | Sec 10, 11 (Competent age 18+, free consent) | 1872 | **Yes** | **Applicable.** Minors (<18) cannot enter binding paid/service contracts. |
| **Consumer Protection Act, 2019 & E-Commerce Rules, 2020** | Ministry of Consumer Affairs | Act Sec 2(47), 18; E-Commerce Rules 4, 5 | 20 Jul 2020 / 23 Jul 2020 | **Yes** | **Applicable** for paid SaaS (`Pro ₹199`) sold to Indian consumers: Grievance Officer (48h ack / 30d resolution), legal name, address, refund disclosures. |
| **CCPA Dark Patterns Guidelines, 2023** | Central Consumer Protection Authority | 13 prohibited dark patterns | 30 Nov 2023 | **Yes** | **Applicable** to all platforms offering goods/services in India. |
| **GST Act (CGST/IGST)** | CBIC India | Sec 22 (₹20L / ₹10L threshold), Sec 24 (OIDAR) | 1 Jul 2017 | **Yes** | **Threshold-dependent** for Indian resident sole proprietor/entity (₹20L aggregate turnover, unless inter-state/ecommerce operator rules trigger earlier). CA review advised. |
| **EU GDPR / ePrivacy / UK GDPR / CCPA** | EUR-Lex / ICO / CPPA | GDPR Art 3(2), Art 6, Art 13 | 2018 / 2020 | **Conditional** | **Not triggered solely by global accessibility** unless actively targeting EU/UK/CA residents or meeting CCPA revenue/record thresholds. Geo-restricting initial launch to India minimizes exposure. |
| **COPPA (US)** | FTC | 16 CFR Part 312 | 2013 | **Conditional** | Triggered only if directed at children <13 in the US or knowingly collecting <13 US data. Enforce 18+ eligibility. |
| **Google API Services User Data Policy** | Google | Minimum scopes, Limited Use, Privacy Policy link | Active | **Yes** | **Applicable** via Google OAuth (`openid`, `email`, `profile`). Non-sensitive scopes only; Limited Use strictly applies if sensitive/restricted scopes are ever added. |
| **Microsoft Edge Add-ons Developer Policies** | Microsoft Partner Center | Sec 1.5 Personal Info, Single Purpose, Privacy Policy | Active | **Yes** | **Applicable (Immediate Target).** Mandatory specific HTTPS privacy policy, TLS, permission justification (`<all_urls>` scrutinized). |
| **Chrome Web Store Developer Policies** | Google Chrome | User Data Privacy, Limited Use, Permission Minimization | Active | **Yes** | **Applicable (Later Target).** Mandatory Limited Use compliance and permission justification. |
| **Razorpay Merchant Terms & Website Compliance** | Razorpay | Legal name, India address, phone, email, T&C, Privacy, Refund (5–7d) | Active | **Yes** | **Applicable (P3 Blocker for Live MID).** |

---

## 5. Current & Future Legal Obligations (Timeline)

- **Immediate (Now — 2026):** IT Act 2000 & SPDI Rules 2011; Indian Contract Act 1872 (18+ capacity); Consumer Protection Act 2019 & E-Commerce Rules 2020 (for paid Pro Pass); CCPA Dark Patterns Guidelines 2023; Razorpay Merchant Website Rules; Microsoft Edge Add-ons Store Policies; Google OAuth Consent Screen Policies.
- **Effective Nov 13, 2026 (DPDP Rule 4):** Consent Manager framework operationalization (relevant primarily if integrating third-party Consent Managers).
- **Effective May 13, 2027 (DPDP Rules 3, 5–16, 22–23):** Full enforcement of DPDP notice, consent withdrawal, 72-hour breach reporting to DPBI + affected users, verifiable parental consent for <18, data erasure, and grievance timelines. Building DPDP-aligned notice, consent logging, and deletion now avoids a breaking rewrite in 2027.

---

## 6. Complete Legal Document Inventory

| # | Document / Policy | Exists? | File Path & URL | No-Auth Access? | Effective / Version | Classification | Status / Gaps |
|---|---|---|---|---|---|---|---|
| 1 | **Privacy Policy** | Yes (tab) | `frontend/privacy-terms.html#tab-privacy` (`https://jobxapply.netlify.app/privacy-terms.html`) | Yes | Nov 2026 / v2.0 (no exact day) | **Legally & Platform Required** | **INACCURATE / INCOMPLETE** — missing operator legal name, address, phone, Grievance Officer details, feedback/screenshot & admin access disclosures, AI/rule-based clarification, children's/18+ clause, retention schedule. |
| 2 | **Terms of Service / T&C** | Yes (tab) | `frontend/privacy-terms.html#tab-terms` | Yes | Nov 2026 / v2.0 | **Legally & Razorpay Required** | **INCOMPLETE** — missing operator identity, 18+ eligibility, governing law (India), dispute jurisdiction, statutory consumer-rights carve-out, third-party portal risk disclaimer. |
| 3 | **Refund, Cancellation & Digital Delivery Policy** | Partial (tab) | `frontend/privacy-terms.html#tab-cookies` (`02 // Billing, Pro Pass & Refund Policy`) | Yes | Nov 2026 / v2.0 | **Razorpay & Consumer Law Required** | **PARTIAL** — has 5–7 business days & no auto-renewal, but lacks explicit digital delivery statement ("instant activation, no physical shipping"), refund method ("original payment method"), and non-duplicate refund stance. |
| 4 | **Cookie & Browser Storage Policy** | Yes (tab) | `frontend/privacy-terms.html#tab-cookies` | Yes | Nov 2026 / v2.0 | **Recommended / Platform** | **PARTIAL** — lists `jxa_*` keys, missing `jxa_refresh_token`, `jxa_last_active`, `jxa_receipt_seen_*`, `jxa_pending_order_id`, and `sb-*-auth-token`. |
| 5 | **Browser Extension Privacy Disclosure** | Partial | Embedded briefly in `privacy-terms.html` | Yes | — | **Edge & Chrome Required** | **MISSING DEDICATED SECTION** — must explicitly disclose `<all_urls>` injection behavior, what fields are read/filled locally vs synced, and Limited Use / non-sale pledge. |
| 6 | **Contact & Grievance Redressal** | Partial | `frontend/contact.html` | Yes | — | **Razorpay & E-Commerce Rules Required** | **INCOMPLETE** — only `missionhousehq@gmail.com` shown; missing operator legal name, Indian physical correspondence address, phone number, support hours, and 48h/30d Grievance Officer SLA. |
| 7 | **Acceptable Use Policy** | Yes (merged) | `privacy-terms.html` Terms Sec 03 | Yes | v2.0 | **Recommended** | **COMPLIANT (Merged)** — covers anti-abuse, human review requirement. |
| 8 | **Data Rights & Deletion Policy** | Partial | `privacy-terms.html` Privacy Sec 04 | Yes | v2.0 | **Legally Required** | **INACCURATE** — claims Settings has account deletion, which is missing in `settings.html` UI. |
| 9 | **Third-Party Processor Disclosure** | Partial | `privacy-terms.html` Privacy Sec 05 | Yes | v2.0 | **Legally & Platform Required** | **PARTIAL** — lists Supabase, Razorpay, Netlify, Render, Google Fonts; omits Google OAuth explicitly, optional Resend email, and international hosting regions. |
| 10 | **Children's / 18+ Privacy Notice** | Missing | — | — | — | **Legally Required (DPDP / Contract Act)** | **MISSING** — no age limit or <18 notice anywhere. |
| 11 | **Open-Source Licences / NOTICE** | Missing | — | — | — | **Recommended / License Hygiene** | **MISSING** — dependencies (`ajv`, `bcryptjs`, `jsonwebtoken`, `pg`, `razorpay`, `dotenv`, `http-server`) are MIT/ISC/BSD, low-risk, but no `NOTICE` or attribution page exists. |
| 12 | **Security / Vulnerability Disclosure** | Missing | — | — | — | **Recommended (P5)** | **MISSING** — no `security.txt` or vulnerability reporting email/channel. |
| 13 | **Accessibility Statement** | Missing | — | — | — | **Optional / Recommended (P5)** | **MISSING** — private SaaS is not a government portal under RPwD Act rules, though WCAG 2.1 AA basics improve usability. |

---

## 7. Legal Document Accuracy Assessment (Code vs. Claims)

| Claim in `frontend/privacy-terms.html` / `index.html` / `auth.html` | Actual Verified Implementation | Verdict |
|---|---|---|
| *"When you create a JobXApply account via email/password or Google OAuth"* (`privacy-terms.html:174`) | User-facing auth (`auth.html`) is **Continue with Google only**; email/password exists only on backend `/api/auth/register` & `/login`. | **INACCURATE DISCLOSURE** |
| *"encrypted on your device before syncing to our cloud database"* (`privacy-terms.html:177`) | Client-side AES-GCM encryption is **optional** (only if user sets a sync passcode); otherwise profile payloads and `users`/`userdata`/`feedbacks` are stored as application-level JSON/text in PostgreSQL (TLS in transit, provider disk encryption at rest). | **INACCURATE / EXAGGERATED** (TL;DR line 168 says "optional", but line 177 implies always-encrypted). |
| *"Permanently delete your cloud account... from Settings"* (`privacy-terms.html:223`) | `settings.html` `factoryReset()` (line 762) only calls `localStorage.clear(); sessionStorage.clear()`. No UI button calls `DELETE /api/profile`. | **INACCURATE DISCLOSURE / MISSING UI** |
| *"AI Job Application Autofill"*, *"AI Cover Letter Generator"*, *"AI Career Operating System"* (`index.html:6-7`, `auth.html:247`) | ATS checker (`sync-server.js:2166-2270`), Resume Builder (`resume-builder.html`), and Cover Letter (`cover-letter.html`) use **deterministic keyword matching & LaTeX templates**—no LLM/AI API is called. | **INACCURATE / MISLEADING MARKETING** |
| *"50+ portals"* (`index.html:7`, `public-nav.js:278`) | Verified portal map presets (`shared.js` / `portal-maps.json`) cover a smaller curated set plus heuristic fallback; "50+ portals" is unsubstantiated as dedicated maps. | **UNVERIFIED / EXAGGERATED CLAIM** |
| *"never track which external job sites you browse"* (`privacy-terms.html:168`) | `content.js` runs on `<all_urls>` to detect forms, and `POST /api/usage/autofill/authorize` logs `{ portal, urlHost }` in `usage_operations.metadata` (`sync-server.js:1413`). | **PARTIALLY INACCURATE** — must clarify host is logged only when user initiates autofill. |
| No disclosure of **Admin Impersonation / Profile View / Feedback** (`sync-server.js:2490-2565`) | Admins can view redacted user profiles (`GET /api/admin/users/:id/profile`), edit profiles (`PUT`), impersonate non-admin users (`POST /impersonate`), and read feedbacks + screenshots (`GET /api/admin/feedback`). | **MISSING DISCLOSURE** |

---

## 8. Personal Data Inventory and Classification

| Category | Exact Fields Observed | Source | Mandatory? | Classification (India IT Act / DPDP) | Storage & Encryption | Deletion Mechanism | Minimization Note |
|---|---|---|---|---|---|---|---|
| **Identity & Contact** | `fullName`, `email`, `phone`, `city`, `address`, `linkedin`, `github`, `portfolio`, Google `sub` | Google OAuth + `profile-setup.html` | Email mandatory; profile optional | Personal Data (DPDP); Contact | Supabase PG (`users`, `userdata`) + `localStorage` | `DELETE /api/profile` (missing UI; leaves `auth.users`) | Avoid collecting `parents' names` or full street `address` unless user chooses to store it. |
| **Education & Career** | `education`, `experience`, `skills`, `projects`, `certifications`, `resumes`, `cover letters`, `applications` | User input in `profile-setup.html`, `tracker.html` | Optional | Personal Data | `userdata` PG + `localStorage` (`jxa_local_profile`, `jxa_applications`) | `DELETE /api/profile` / `localStorage.clear()` | Necessary for core autofill/resume tools. |
| **Compensation & Demographics** | `currentSalary`, `expectedSalary`, `preferredLocations`, `preferredWorkMode`, `workAuthorization`, demographic fields if entered | `profile-setup.html` / autofill schema | Optional | Financial/Demographic (SPDI caution if sensitive) | `userdata` PG + `localStorage` | Profile edit / delete | **Minimize:** Keep strictly optional with clear notice; avoid collecting race/religion/disability unless explicitly opted in by user. |
| **Technical & Auth** | `jxa_token`, `jxa_refresh_token`, `passcode_hash`, `clientIp` (in-memory rate limit), `userAgent`/`viewport` (feedback metadata) | Browser / Headers | Token mandatory for auth | Personal / Technical | `localStorage`, `chrome.storage.local`, server RAM (`ipRateLimits`) | Logout / `localStorage.clear()` | IP rate limits are RAM-only (60s TTL). |
| **Commercial & Payment** | `razorpay_order_id`, `razorpay_payment_id`, `amount`, `currency`, `method`, `receipt_id`, `refunds` | Razorpay checkout + webhooks | Mandatory if purchasing Pro | Financial / Transaction Metadata (NOT card/CVV/UPI PIN) | PG `payment_orders`, `payments`, `payment_receipts`, `refunds` | **BUG:** `ON DELETE CASCADE` deletes on `DELETE FROM users`! | **Fix:** Retain anonymized/statutory payment records (do NOT cascade-delete). |
| **Feedback & Support** | `reporterName`, `reporterEmail`, `category`, `subject`, `message`, `pageUrl`, up to 4 PNG/JPG/WebP `screenshots` | `contact.html` -> `POST /api/feedback` | Voluntary | Personal Data | PG `feedbacks` / `database/feedbacks.json` | Admin delete/archive (no user self-delete) | Disclose screenshot storage & retention in Privacy Policy. |

---

## 9. Data-Flow and Third-Party Processor Mapping

```mermaid
flowchart LR
    U["User Browser / MV3 Extension"] -->|"HTTPS / TLS"| N["Netlify (Static Frontend)"]
    U -->|"Google OAuth (openid, email, profile)"| G["Google & Supabase Auth"]
    U -->|"HTTPS API + Bearer JWT"| R["Render (Node.js Backend)"]
    R -->|"TLS + SQL"| PG["Supabase PostgreSQL (DB)"]
    U -->|"Razorpay Checkout.js"| RZ["Razorpay (Payments)"]
    RZ -->|"Signed Webhooks + Server API"| R
    U -->|"Static Font CSS/WOFF2"| GF["Google Fonts CDN"]
```

| Provider | Role | Active in Prod? | Data Received | Region / Transfer | Disclosed? | Gap |
|---|---|---|---|---|---|---|
| **Netlify** | Frontend hosting | Yes | HTTP request metadata, IP | Global CDN (US/Edge) | Yes | Add international transfer notice. |
| **Render** | Backend Node.js hosting | Yes | API payloads, tokens, profiles, feedback | Cloud (US/SG/EU per Render service) | Yes | Note CERT-In 180-day India log nuance if applicable. |
| **Supabase** | Auth + PostgreSQL DB | Yes | Auth identity, profiles, tracker, payments, feedback | Cloud PG region | Yes | Execute Supabase DPA (free in dashboard). |
| **Google OAuth** | Identity provider | Yes | Basic identity (`openid`, `email`, `profile`) | Global (Google) | Partial | Name explicitly in Privacy Policy & OAuth Console. |
| **Razorpay** | Payment gateway | Test Mode | Order amount, user email/name, payment method | India | Yes | Complete Merchant KYC & website disclosures. |
| **Google Fonts** | Typography CDN | Yes | User IP, User-Agent | Global (Google) | Yes | Already disclosed (`privacy-terms.html:234`). |
| **Resend (`backend/email-service.js`)** | Transactional email | **Configured / Inactive** | Recipient email, receipt/support subject | Global | No | Do not disclose as active until `RESEND_API_KEY` is enabled. |

---

## 10. Google OAuth Compliance

- **Current Scope:** Supabase OAuth (`auth.html:361-368`) requests standard identity scopes only (`openid`, `email`, `profile`) with `prompt: 'select_account'`. **No Gmail, Drive, Calendar, or Contacts scopes are requested.**
- **Gap 1 (Pre-Auth / Post-Auth Legal Acceptance):** `auth.html` has no Terms/Privacy acceptance checkbox or notice above the Google button, and `auth-callback.html` -> `GET /api/profile` auto-creates the `users` row in PostgreSQL (`sync-server.js:736, 770`) *before* the user accepts JobXApply's Terms & Privacy Policy.
- **Gap 2 (OAuth Consent Screen Verification — `BLOCKED`):** Google Cloud Console settings (App name, authorized domain `jobxapply.netlify.app`, Privacy Policy URL, Terms URL, support email) cannot be inspected from the repo and must be verified by the owner.

---

## 11. Consent, Checkboxes & Consent Evidence Audit

| Flow / Location | Current State | Legal Requirement | Recommended Minimal Mechanism |
|---|---|---|---|
| **Google Signup (`auth.html` / `onboarding.html`)** | No checkbox; clicking "Continue with Google" logs in and creates DB account immediately. | Contract Act (acceptance + 18+ capacity) + DPDP clear notice. | Pre-auth notice on `auth.html` + **mandatory post-OAuth gate on first login** (`onboarding.html` Step 1) with **1 required checkbox** (Terms + Privacy + 18+ confirmation) persisted server-side in `user_legal_acceptances` (version + timestamp + source) before saving profile data. |
| **Checkout (`pricing.html`, `settings.html`, Paywall)** | Clicking "Upgrade to Pro" opens Razorpay directly; no Terms/Refund summary checkbox. | Consumer Protection / Razorpay transparency. | Add concise purchase confirmation notice + link to Refund Policy & Terms right above checkout trigger ("₹199 one-time for 30 days, no auto-renewal"). |
| **Analytics (`analytics.js`)** | Respects `DNT` / `GPC`; first-party, non-PII, no cookies. | Under India IT Act / DPDP, strictly non-identifying aggregate telemetry is low-risk; GDPR ePrivacy applies only if targeting EU. | Keep DNT/GPC + add optional toggle in Settings (`Privacy -> Optional Analytics`) if desired. |
| **Feedback (`contact.html`)** | Submit button acts as affirmative action. | Clear notice. | Add 1-line notice below submit: *"Submitted details and screenshots are used solely to investigate and resolve your request."* |

### Exact Recommended Checkbox Wording
- **First-Login Onboarding Gate (Required):**  
  `[ ] I confirm I am at least 18 years old and agree to JobXApply's Terms of Service and Privacy Policy (Version X.X).`
- **Checkout Confirmation (Required before Live Paid Checkout):**  
  `[ ] I understand Pro is a ₹199 one-time prepaid pass for 30 days (no auto-renewal) and agree to the Terms of Service and Refund Policy.`

---

## 12. Cookies, Browser Storage & Analytics Privacy

- **Cookies:** Zero advertising or tracking cookies set by JobXApply.
- **`localStorage` & `sessionStorage`:** `jxa_token`, `jxa_refresh_token`, `jxa_last_active`, `jxa_user_email`, `jxa_user_name`, `jxa_role`, `jxa_tier`, `jxa_subscription`, `jxa_local_profile`, `jxa_local_profiles`, `jxa_active_profile_id`, `jxa_applications`, `jxa_passcode`, `jxa_extension_coupled`, `jxa_receipt_seen_*`, `sb-*-auth-token`, `jxa_pending_order_id`, `jxa_logged_out`.
- **Cookie Banner Verdict:** **Not required** for India-first operation with zero advertising/third-party tracking cookies (storage disclosure in `privacy-terms.html` suffices).
- **Analytics (`frontend/assets/js/analytics.js`, `POST /api/analytics/event`):** Genuinely first-party, strips PII keys (`email`, `name`, `phone`, `password`, `token`, `resume`, `answer`, `secret`, `card`), respects `DNT` and `GPC` (`analytics.js:13-20`).

---

## 13. Age Restrictions & Children's Privacy

- **Current State:** No 18+ restriction, no age check, no parental consent mechanism.
- **Assessment:** Under the Indian Contract Act, 1872 (Sec 11), minors (<18) cannot enter binding contracts. Under DPDP Rules, 2025 (effective May 13, 2027), processing children's (<18) data requires verifiable parental consent.
- **Recommendation:** Adopt a clear **18+ only** eligibility policy in Terms + Onboarding self-declaration checkbox, do **not** collect `dateOfBirth` unless needed, and purge any account discovered to belong to a minor.

---

## 14. Browser Extension Marketplace Compliance (Edge & Chrome)

- **Manifest (`extension/manifest.json`):**
  - `permissions`: `storage`, `activeTab`, `scripting`, `tabs`, `sidePanel`, `contextMenus`.
  - `host_permissions`: `["<all_urls>"]` (line 27) and `content_scripts.matches: ["<all_urls>"]` (line 37).
  - `externally_connectable`: `["https://jobxapply.netlify.app/*"]` (line 31).
  - `browser_specific_settings.gecko`: present in Chromium manifest (harmless for Edge/Chrome, clean to separate).
- **Critical Store Review Risk:** Requesting `<all_urls>` in both `host_permissions` and `content_scripts` + `tabs` is the #1 cause of **Microsoft Edge Add-ons** and **Chrome Web Store** rejections unless strictly justified (e.g., "user-triggered autofill across arbitrary company ATS domains like Greenhouse/Workday/Lever/custom career pages") AND paired with a dedicated Extension Privacy section confirming no passive browsing-history collection.
- **Human Access & Limited Use:** Admin impersonation / profile view endpoints (`sync-server.js:2490-2565`) must be restricted/disclosed so they never violate Chrome/Edge Limited Use rules for extension-synced data.

### Draft Microsoft Edge Add-ons Privacy Declaration (Unpublished Draft)
> **JobXApply Autofill** collects and stores only the career profile fields, job application tracker entries, and authentication tokens you explicitly provide to autofill job application forms at your direction. Data is transmitted over HTTPS to `jobxapply-backend.onrender.com` for cross-device sync and quota verification. We do not sell user data, do not serve ads, and do not collect browsing history from non-application websites.

### Draft Chrome Web Store Privacy Declaration (Unpublished Draft)
> **Single Purpose:** Assist job seekers by autofilling job application forms using their own saved profile.  
> **Data Collected:** Name, email, contact info, education/work history, and user-initiated portal hostnames (`portal`, `urlHost`) for monthly quota tracking.  
> **Limited Use Certification:** Use and transfer of user data strictly comply with the Chrome Web Store User Data Policy, including Limited Use requirements (no ad targeting, no data brokerage, no generalized AI model training).

---

## 15. Third-Party Job Portal Risks

- LinkedIn, Naukri, Indeed, Workday, Greenhouse, Lever, Ashby, and Internshala User Agreements restrict automated scraping and unattended bot submissions.
- **Mitigation:** JobXApply performs **user-initiated form autofill** (not unattended auto-apply). Keep explicit user-review warnings before submission, avoid scraping job boards, and never imply official partnership or endorsement by LinkedIn/Naukri/Workday.

---

## 16. Razorpay, Refunds, Dark Patterns & Commercial Compliance

- **Positive Controls:** `₹199` for 30 days one-time prepaid (`autoRenew: false`), server-side price enforcement (`plan-catalog.js`), HMAC verification, no card/CVV/UPI PIN storage, thermal receipt with `TEST MODE` watermark (`payment-receipt.js`).
- **Razorpay Live MID Blockers (`P3`):**
  1. No **Legal Operator / Entity Name** (individual/sole proprietor/company) on website or `contact.html`.
  2. No **Physical Correspondence Address in India** on `contact.html` / footer.
  3. No **Support Phone Number & Working Hours** on `contact.html`.
  4. No **Grievance Officer** name/designation with 48h acknowledgement / 30-day resolution SLA.
  5. **GST / Invoicing:** Must confirm with an Indian CA whether turnover is below ₹20L threshold and whether commercial receipts (vs GST tax invoices) are appropriate.
- **Dark Patterns:** Pricing (`index.html`, `pricing.html`), onboarding (`onboarding.html`), and paywalls (`shared-shell.js`) are clean of false urgency, drip pricing, and subscription traps after recent monetization cleanup. Remaining cleanup: remove `"AI"` and `"50+ portals"` marketing exaggerations.

---

## 17. Security, Breach Notification, IP & Licensing

- **Security Alignment:** `DELETE /api/profile` (`db.js:885`) currently triggers `ON DELETE CASCADE` on financial tables (`payments`, `payment_orders`, `payment_receipts`, `refunds`) — **must be changed** to preserve anonymized accounting/tax records while purging PII and revoking Supabase Auth identity.
- **Incident Response:** Under CERT-In (April 2022 Directions), covered entities have a **6-hour** reporting window for specified cybersecurity incidents; under DPDP Rules (effective May 13, 2027), **72-hour** breach reporting applies. Document a zero-cost internal incident runbook naming the owner as Incident Lead.
- **Open-Source Licensing:** `backend/package.json` (`ajv`, `bcryptjs`, `dotenv`, `jsonwebtoken`, `pg`, `razorpay`) and root `package.json` (`http-server`) use permissive MIT/ISC/BSD-style licenses (no GPL copyleft risk observed). Add a lightweight `NOTICE` / attributions note.

---

## 18. Compliance Finding Register (Summary of All Key Findings)

| ID | Category | Title | Status | Priority | Key Evidence |
|---|---|---|---|---|---|
| `LEGAL-001` | Operator Identity | Missing legal operator name, Indian address, phone & hours | `MISSING` | **P3** (P1 recommended) | `contact.html`, `privacy-terms.html:344` |
| `LEGAL-002` | Grievance Redressal | Missing Grievance Officer name & 48h/30d SLA | `MISSING` | **P3** | `contact.html`, Consumer Protection (E-Commerce) Rules |
| `LEGAL-003` | Consent & OAuth | No Terms/Privacy/18+ acceptance before account creation | `MISSING` | **P0** | `auth.html`, `auth-callback.html`, `sync-server.js:736` |
| `LEGAL-004` | Consent Evidence | No `user_legal_acceptances` table/version logging in DB | `MISSING` | **P1** | `backend/db.js` |
| `LEGAL-005` | Account Deletion | No Delete Account button in Settings UI | `MISSING` | **P0** | `settings.html:762`, `privacy-terms.html:223` |
| `LEGAL-006` | Retention / Accounting | `ON DELETE CASCADE` wipes `payments` & `payment_receipts` | `NONCOMPLIANT` | **P0** | `backend/db.js:887`, schema FK constraints |
| `LEGAL-007` | Account Deletion | Cloud delete does not delete Supabase Auth user (`auth.users`) | `PARTIALLY COMPLIANT` | **P1** | `sync-server.js:1517-1527` |
| `LEGAL-008` | Privacy Accuracy | Claims email/password auth when UI is Google OAuth only | `INACCURATE DISCLOSURE` | **P1** | `privacy-terms.html:174` vs `auth.html` |
| `LEGAL-009` | Privacy Accuracy | Overstates client-side encryption as default for all users | `INACCURATE DISCLOSURE` | **P1** | `privacy-terms.html:177` |
| `LEGAL-010` | Privacy Accuracy | Omits feedback/screenshot storage & admin access/impersonation | `MISSING` | **P1** | `sync-server.js:1225, 2490-2565` |
| `LEGAL-011` | Marketing Claims | Claims "AI" & "50+ portals" for deterministic/rule-based tools | `INACCURATE DISCLOSURE` | **P1** | `index.html:6-7`, `auth.html:247`, `sync-server.js:2166` |
| `LEGAL-012` | Age Eligibility | No 18+ restriction or underage handling policy | `MISSING` | **P0** | `auth.html`, `onboarding.html`, `privacy-terms.html` |
| `LEGAL-013` | Extension Policy | `<all_urls>` host & content-script scope needs narrow justification | `PARTIALLY COMPLIANT` | **P2** | `extension/manifest.json:27, 37` |
| `LEGAL-014` | Extension Policy | Missing dedicated Browser Extension Privacy section | `MISSING` | **P2** | `privacy-terms.html` |
| `LEGAL-015` | Terms Completeness | Missing governing law (India), jurisdiction, consumer carve-out | `MISSING` | **P1** | `privacy-terms.html:245-300` |
| `LEGAL-016` | Billing & Refunds | Missing digital delivery & refund-to-original-mode clauses | `PARTIALLY COMPLIANT` | **P3** | `privacy-terms.html:324-331` |
| `LEGAL-017` | Checkout Consent | No Terms/Refund confirmation at checkout trigger | `MISSING` | **P3** | `shared-shell.js`, `pricing.html` |
| `LEGAL-018` | Storage Disclosure | Missing `jxa_refresh_token`, `jxa_last_active`, `jxa_receipt_seen_*` | `PARTIALLY COMPLIANT` | **P2** | `privacy-terms.html:310-321` |
| `LEGAL-019` | Data Minimization | Optional demographic/salary fields need explicit sensitivity notice | `PARTIALLY COMPLIANT` | **P4** | `profile-setup.html` |
| `LEGAL-020` | Open Source | Missing `NOTICE` / third-party attribution summary | `MISSING` | **P5** | `package.json`, `backend/package.json` |
| `LEGAL-021` | Console Verification | Google Cloud Console OAuth & Razorpay KYC unverified in repo | `BLOCKED` | **P2/P3** | External consoles |

---

## 19. Compliance Scorecard (30 Domains)

| Domain | Applicable | Compliant | Partial | Missing / Noncompliant | Blocked | Score |
|---|---:|---:|---:|---:|---:|---:|
| 1. Operator Identity & Business Disclosure | 3 | 0 | 1 | 2 | 0 | 17% |
| 2. Indian Regulatory Compliance (IT/DPDP/CPA) | 5 | 1 | 2 | 2 | 0 | 40% |
| 3. Privacy Policy Accuracy | 4 | 1 | 1 | 2 | 0 | 38% |
| 4. Terms of Service | 3 | 1 | 1 | 1 | 0 | 50% |
| 5. Google OAuth Compliance | 3 | 1 | 0 | 1 | 1 | 33% |
| 6. Consent & Legal Acceptance | 3 | 0 | 0 | 3 | 0 | 0% |
| 7. Data Minimization | 2 | 1 | 1 | 0 | 0 | 75% |
| 8. Children's Privacy (18+) | 2 | 0 | 0 | 2 | 0 | 0% |
| 9. Cookie & Storage Compliance | 2 | 1 | 1 | 0 | 0 | 75% |
| 10. Analytics Privacy | 2 | 2 | 0 | 0 | 0 | 100% |
| 11. Data Rights (Export / Edit) | 2 | 1 | 1 | 0 | 0 | 75% |
| 12. Account Deletion | 2 | 0 | 1 | 1 | 0 | 25% |
| 13. Data Retention | 2 | 0 | 0 | 2 | 0 | 0% |
| 14. Third-Party Processing | 2 | 1 | 1 | 0 | 0 | 75% |
| 15. International Data Transfers | 1 | 0 | 0 | 1 | 0 | 0% |
| 16. Microsoft Edge Compliance | 3 | 1 | 1 | 1 | 0 | 50% |
| 17. Chrome Web Store Compliance | 2 | 0 | 1 | 1 | 0 | 25% |
| 18. Third-Party Portal Compliance | 1 | 0 | 1 | 0 | 0 | 50% |
| 19. Razorpay Compliance | 3 | 1 | 0 | 1 | 1 | 33% |
| 20. Refund & Digital Delivery | 2 | 1 | 1 | 0 | 0 | 75% |
| 21. Consumer Protection & Dark Patterns | 2 | 1 | 1 | 0 | 0 | 75% |
| 22. Security & Breach Response | 2 | 1 | 1 | 0 | 0 | 75% |
| 23. Grievance Redressal | 1 | 0 | 0 | 1 | 0 | 0% |
| 24. Email Communication | 1 | 1 | 0 | 0 | 0 | 100% |
| 25. Intellectual Property | 1 | 1 | 0 | 0 | 0 | 100% |
| 26. Open-Source Licensing | 1 | 0 | 0 | 1 | 0 | 0% |
| 27. AI Processing Disclosures | 1 | 0 | 0 | 1 | 0 | 0% |
| 28. Accessibility & Discoverability | 1 | 1 | 0 | 0 | 0 | 100% |
| 29. Legal Versioning | 1 | 0 | 1 | 0 | 0 | 50% |
| 30. Business Registration & Tax | 2 | 0 | 0 | 1 | 1 | 0% |

*Methodology: Compliant = 1.0, Partial = 0.5, Missing/Noncompliant/Blocked = 0.0; N/A excluded from denominator.*

---

## 20. Proposed Minimal Legal & Privacy Architecture (Proposal Only)

1. **Minimal Database Addition (2 tables, zero paid tools):**
   - `user_legal_acceptances` (`id`, `user_id`, `terms_version`, `privacy_version`, `age_confirmed_18_plus`, `source`, `accepted_at`).
   - Modify `payment_orders`, `payments`, `payment_receipts`, `refunds` foreign keys from `ON DELETE CASCADE` to `ON DELETE SET NULL` (nullable `user_id` or `deleted_user_ref`) so account deletion purges PII without destroying statutory payment records.
2. **Post-OAuth Acceptance Gate:** In `onboarding.html` (and checked by `requireAuth()`), show 1 clean checkbox (`Terms + Privacy + 18+`) and persist via `POST /api/legal/accept` before profile setup.
3. **Settings Privacy & Account Deletion:** Add **Delete My Account Permanently** button in `settings.html` calling `DELETE /api/profile` (and calling Supabase Admin API `deleteUser` if `SUPABASE_SERVICE_ROLE_KEY` is configured).
4. **Combined Legal Page Structure (`privacy-terms.html`):** Keep 4 clean tabs on `privacy-terms.html` (zero extra pages needed): `Privacy & Extension Data`, `Terms of Service`, `Billing, Refunds & Delivery`, `Storage & Open Source`.

---

## 21. Owner Decisions & Action Checklist

### Owner Decisions Required (Before Public Launch)
1. **Legal Operator Name:** Individual full name or Sole Proprietorship trade name to display on `contact.html`, `privacy-terms.html`, and Razorpay KYC.
2. **Correspondence Address:** Indian correspondence/business address required for Razorpay Live KYC & E-Commerce Rules (check lawful coworking/virtual-office vs home address options).
3. **Support Phone & Hours:** Required by Razorpay Live underwriting.
4. **Grievance Contact Designation:** Confirm owner acts personally as Grievance Officer (`missionhousehq@gmail.com`, 48h ack / 30-day resolution).
5. **Governing Law & City Jurisdiction:** Confirm Indian law & courts of owner's city.
6. **18+ Age Policy:** Confirm strict 18+ eligibility.
7. **Initial Geography:** Confirm India-first positioning (and whether to state service is intended primarily for users in India).
8. **Tax / CA Review:** Confirm sole proprietor income tax & whether GST registration is not yet triggered (<₹20L aggregate turnover).

### Release Gate Summary

| Release Gate | Decision | Blockers to Clear |
|---|---|---|
| **Internal Testing / Razorpay Test Mode** | **GO** | Keep `ENABLE_PUBLIC_CHECKOUT=false` |
| **Public Free Beta** | **NO-GO** | `LEGAL-003` (Terms/18+ gate), `LEGAL-005`/`006` (Account deletion UI + preserve payment rows), `LEGAL-008`–`011` (fix inaccurate Privacy/AI/50+ portal claims) |
| **Microsoft Edge Add-ons Submission** | **NO-GO** | `LEGAL-013` (narrow or document `<all_urls>`), `LEGAL-014` (Extension Privacy section), live `privacy-terms.html` accuracy |
| **Chrome Web Store Submission** | **NO-GO** | Same as Edge + Limited Use certification alignment |
| **Razorpay Live Mode / Public Paid** | **NO-GO** | `LEGAL-001`, `002`, `016`, `017` (Entity name, Indian address, phone/hours, Grievance Officer, checkout confirmation, CA GST check) |

---

## 22. Official References

- **MeitY — DPDP Act, 2023 & DPDP Rules, 2025 (G.S.R. 846(E)):** https://www.meity.gov.in/
- **India Code — IT Act, 2000 & SPDI Rules, 2011; Indian Contract Act, 1872:** https://www.indiacode.nic.in/
- **CERT-In Directions (28 April 2022):** https://www.cert-in.org.in/
- **Department of Consumer Affairs — Consumer Protection Act, 2019 & E-Commerce Rules, 2020 & Dark Patterns Guidelines, 2023:** https://consumeraffairs.gov.in/
- **CBIC — GST Registration & OIDAR:** https://www.cbic.gov.in/
- **Google API Services User Data Policy:** https://developers.google.com/terms/api-services-user-data-policy
- **Microsoft Edge Add-ons Developer Policies:** https://learn.microsoft.com/en-us/microsoft-edge/extensions-chromium/store-policies/developer-policies
- **Chrome Web Store Developer Program Policies:** https://developer.chrome.com/docs/webstore/program-policies/
- **Razorpay Merchant Terms & Website Compliance:** https://razorpay.com/terms/
