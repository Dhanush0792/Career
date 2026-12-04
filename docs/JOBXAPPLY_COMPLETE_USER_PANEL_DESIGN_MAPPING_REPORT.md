# JobXApply — Complete User Panel Architecture, Functionality & Design Mapping Report

**Date:** 2026-11-29  
**Scope:** Inspection, discovery, documentation, and redesign mapping ONLY (no application code, CSS, HTML, backend, or database files modified).  
**Verification Basis:** Source-code inspection of the latest local repository (`D:\Projects\CareerBridge`). Live browser rendering screenshots were not captured in this inspection run and are marked unverified.

---

## 1. Executive Summary

JobXApply's authenticated user panel comprises **14 authenticated / user-workflow HTML pages** (plus 14 public/SEO/showcase pages and 16 admin pages) backed by a centralized client shell (`frontend/shared-shell.js`, 3,800 lines), a dark glassmorphism stylesheet (`frontend/style-glass.css`), a thermal receipt modal (`frontend/payment-receipt.js`, `frontend/payment-receipt.css`), and a Node.js backend (`backend/sync-server.js`, 84 unique `/api/*` endpoints).

Key structural findings for the upcoming redesign:
1. **Fragmented Design Systems:** `style-glass.css` (`#0B1020` deep space navy + `#5B4FE8` indigo + `#2FDDC4` teal + `JetBrains Mono` / `Barlow Condensed`) governs most pages, while `profile-setup.html` was recently migrated to a flat charcoal system (`--profile-bg: #141619` + `Inter`).
2. **Duplicate & Hardcoded Logic:** `autofill-lab.html` hardcodes `http://localhost:8787/api/maps` instead of `SYNC_API`; `settings.html` line 655 still renders `Autofills: used/10` despite unlimited Free autofill; `extension-setup.html` still exposes `SIMULATE EXTENSION PAIRING`; `salary-calculator.html` relies on a static client-side `SALARY_BENCHMARKS` object.
3. **Strong Functional Core:** `shared-shell.js` already centralizes auth, silent token refresh, AES-GCM passcode encryption, IndexedDB document binaries (`CareerBridgeDocsDB`), deterministic resume/JD parsing, ATS scoring, Razorpay checkout, and application tracker sync—making a clean visual redesign feasible without rewriting core logic, provided all DOM IDs and event hooks are preserved.

---

## 2. Complete User Panel Page Inventory

| # | Page Name | File Path | Route / URL | Auth | Free / Pro | Status |
|---|---|---|---|---|---|---|
| 1 | Dashboard (Command Center) | `frontend/dashboard.html` | `/dashboard.html` | `requireAuth()` | Both | Implemented |
| 2 | Career Profile 2.0 | `frontend/profile-setup.html` | `/profile-setup.html#<section>` | `requireAuth()` | Both | Implemented (Charcoal V2 UI) |
| 3 | Resume Builder / Studio | `frontend/resume-builder.html` | `/resume-builder.html` | `requireAuth()` | Free (2 tpl, 5 PDFs/mo) / Pro (6 tpl, Unlim, LaTeX) | Implemented |
| 4 | ATS Checker | `frontend/ats-checker.html` | `/ats-checker.html` | Public + Auth sync | Free (10/mo) / Pro (Unlim) | Implemented |
| 5 | Cover Letter Studio | `frontend/cover-letter.html` | `/cover-letter.html` | `requireAuth()` | Free (1 tpl, 5/mo) / Pro (10 tpl, Unlim) | Implemented |
| 6 | Application Tracker | `frontend/tracker.html` | `/tracker.html` | `requireAuth()` | Both (Unlimited) | Implemented |
| 7 | Autofill Lab | `frontend/autofill-lab.html` | `/autofill-lab.html` | `requireAuth()` | Both | Partially broken (`localhost:8787` hardcoded) |
| 8 | Browser Extension Setup | `frontend/extension-setup.html` | `/extension-setup.html` | `requireAuth()` | Both | Implemented (contains dev `simulatePairing` button) |
| 9 | Settings & Account | `frontend/settings.html` | `/settings.html` | `requireAuth()` | Both | Implemented (stale `Autofills: used/10` string) |
| 10 | Salary Benchmark & Negotiator | `frontend/salary-calculator.html` | `/salary-calculator.html` | Public + Shell | Both | Implemented (static benchmarks) |
| 11 | Onboarding Wizard | `frontend/onboarding.html` | `/onboarding.html` | `requireAuth()` | Both | Implemented |
| 12 | Jobs Discovery | `frontend/jobs.html` | `/jobs.html` | `requireAuth()` | Both | Implemented |
| 13 | Apply Sandbox | `frontend/apply-sandbox.html` | `/apply-sandbox.html` | `requireAuth()` | Both | Experimental / Testing fixture |
| 14 | Auth / Callback / Reset | `frontend/auth.html`, `auth-callback.html`, `reset-password.html` | `/auth.html`, etc. | Public entry | Both | Implemented (Google-only OAuth active) |

*Related Public Showcase Pages (Non-Auth):* `resume-builder-info.html`, `cover-letter-info.html`, `autofill-lab-info.html`, `gov-resizer.html`, `gov-ibps-po.html`, `gov-ssc-cgl.html`, `pricing.html`, `extension-landing.html`.

---

## 3. Existing Navigation Architecture

- **Authenticated Top Nav (`renderNav()` in `frontend/shared-shell.js` line 1592):** Fixed `56px` top bar (`#main-nav`) displaying brand logo (`assets/app-logo.png?v=7`), page links (`Dashboard`, `Profile`, `Resume`, `ATS`, `Cover Letter`, `Tracker`, `Jobs`, `Autofill Lab`, `Extension`, `Settings`), conditional Admin link (`role === 'admin'`), and `Logout` button.
- **Profile Sidebar (`profile-setup.html`):** Sticky `244px` left sidebar with 4 groups (`Profile`, `Professional information`, `Resources`, `Application preferences`) + `Import resume` + `Account & sync`, plus `#pv2-mobile-select` on `< 960px`.
- **Recommendation for Redesign:** Consolidate `renderNav()` into a persistent collapsible left sidebar across all 14 authenticated pages (`Overview`, `Career Profile`, `Resume Studio`, `Cover Letter Studio`, `ATS Checker`, `Application Tracker`, `Salary Guide`, `Autofill Lab`, `Extension Setup`, `Settings`), using full-bleed workspace mode (collapsed sidebar) on `Resume Studio` and `Cover Letter Studio`.

---

## 4. Detailed Page-by-Page Component Inventory

1. **Dashboard (`frontend/dashboard.html`):**
   - `#sys-broadcast-banner` (admin announcement from `/api/admin/banner`), Welcome Header (`#op-name`, `#sync-dot`, `#sync-label`, `#op-version`, `#op-updated`), `CB-01` Profile Readiness card (`#comp-pct`, `#comp-sub`, `#comp-bar`, `#comp-hint`, `#comp-checklist`), `CB-02` Core Toolkit (6 tool links), `CB-03` Sync & Extension Status (`#ext-status-card`, `#m-version`, `#m-updated`, `#m-fields`, `#m-apps`, `#m-tier`, `#console`), `CB-04` Application Tracker table (`#tracker-wrap`, `#open-add-modal`), `#add-app-modal`, `#profile-modal-overlay`, `#snapshot-modal`.
   - *Derivable Real Metrics (No New Backend):* Applications this week/month, interview conversion rate, stalled 14d+ count, saved resume drafts count (`jxa_generated_resumes`), active persona count.
2. **Career Profile (`frontend/profile-setup.html`):**
   - `#pv2-sync-status`, `#persona-selector`, `#pv2-mobile-select`, `.profile-v2-sidebar`, `#top-dropzone` (`#top-resume-input`), `#section-overview`, `#section-basics` (Identity, Contact, Address, Preferred Locations w/ `Other` chip + work mode + salary), `#section-academic` (10th, 12th, Grad, collapsible PG/PhD + document upload tiles), `#section-certifications`, `#section-skills` (chip input), `#section-experience` (experience, projects, resume/cover drafts), `#section-vault` (Q&A + `#custom-snippets-list`), `#section-screening` (Work auth, sponsorship, voluntary disclosures), `#section-security` (Sync passcode, cloud backup).
3. **Resume Studio (`frontend/resume-builder.html`):**
   - `#resume-intake-screen` (Target role, experience level, company, 6-template gallery `F01–F03`, `E01–E03`, extension-tailoring banner, `#generated-resumes-section`), `#gen-loading-modal`, `#resume-builder-app` (Left accordion editor: Header, Summary, Experience, Education, Skills, Projects, Certifications, Additional; Right `#live-preview-sheet` with zoom/fit, PDF export, LaTeX `.tex` export [Pro]).
4. **ATS Checker (`frontend/ats-checker.html`):**
   - Role selector (`#select-role`), JD textarea (`#jd-input`) + `validateJobDescription()` guard, Resume PDF/DOCX dropzone, `#jd-extracted-preview`, `#score-number` + breakdown bars (Parseability, Title, Keyword, Density, Achievement, Completeness) via `scoreResumeData()`. Explicitly an estimate, not an employer ATS guarantee.
5. **Salary Calculator (`frontend/salary-calculator.html`):**
   - `#inp-role`, `#inp-location`, `#inp-offer`, `#benchmark-standing`, percentile meter, counter-offer email templates + copy buttons. Uses static `SALARY_BENCHMARKS` object in JS (not external live market API).
6. **Cover Letter Studio (`frontend/cover-letter.html`):**
   - Manual Company, Job Title, Template (`01–10`; `01` Free, `01–10` Pro), Experience level, Tone, Recipient details, `#gen-btn` (`GENERATE COVER LETTER`), live preview, `.tex`/`.txt`/PDF export, extension-tailoring banner.
7. **Application Tracker (`frontend/tracker.html`):**
   - 6 metric cards (`#stat-total`, `#stat-active`, `#stat-interview`, `#stat-offer`, `#stat-stalled`, `#stat-rate`), `#search-input`, `#filter-status`, View switcher (`Table`, `Kanban`, `Analytics`), `Export CSV`, `#apps-body`, `#kanban-container`, `#analytics-container` (Funnel + Portal ROI). Merges `localStorage` + `/api/tracker`.
8. **Autofill Lab (`frontend/autofill-lab.html`):**
   - `#portal-list` (Tier 1/2/3 portals), `#field-map-wrap`, `#profile-snap`, `#console`. *Bug:* line 279 fetches `http://localhost:8787/api/maps` instead of `${SYNC_API}/maps`.
9. **Extension Setup (`frontend/extension-setup.html`):**
   - Browser tabs (Chrome, Brave, Edge, Opera, Perplexity, Firefox), `DOWNLOAD ZIP` (`/api/extension/download`), Pairing Code (`#pairing-code`, `#code-expiry`, `regenerateCode()`, `copyCode()`), `#ext-status-badge`, `#simulate-pair-btn` (dev control that should be hidden in production), Portal Tiers & 5-step diagram.
10. **Settings (`frontend/settings.html`):**
    - Account info, Subscription & Usage (`#sub-plan-badge`, `#sub-free-usage-line` — *bug:* line 655 displays `Autofills: used/10`), Payment History + Receipt modal (`JobXApplyReceipt.show()`), JSON Export (`/api/profile/export`), CSV Export, Delete Account (`/api/profile` `DELETE` with `DELETE` prompt), Privacy & Analytics Consent (`/api/legal/acceptance`, `/api/legal/consent`).
11. **Onboarding (`frontend/onboarding.html`), Jobs (`frontend/jobs.html`), Apply Sandbox (`frontend/apply-sandbox.html`):**
    - Onboarding: 3-step setup + Free/Pro comparison. Jobs: `/api/jobs/search`. Apply Sandbox: synthetic form test fixture.

---

## 5. Complete Career Profile Field Dictionary

`frontend/profile-setup.html` manages **88 flat `FIELDS` keys** plus `skillsList[]`, `certifications[]`, `uploadedDocs{}` (stored in `CareerBridgeDocsDB` IndexedDB + inline `<= 1.5 MB` data URLs for extension sync), and `customSnippets[]`. `database/canonical-field-registry.json` (`v2026-11-v2`) maps **39 canonical fields** across 11 sections (`personal`, `education`, `employment`, `skills`, `projects`, `credentials`, `documents`, `links`, `preferences`, `authorization`, `answers`):
- **Personal (12):** `fullName`, `firstName`, `lastName`, `email`, `alternativeEmail`, `phoneCode`, `phone`, `city`, `state`, `country`, `pincode`, `headline`.
- **Education (20 flat + repeatable):** `edu10_*`, `edu12_*`, `eduGrad_*`, `eduPG_*`, `eduMasters_*`, `eduPhD_*` (`school/college`, `board/degree`, `stream`, `year`, `cgpa`).
- **Employment & Links (8):** `employmentStatus`, `currentCompany`, `totalExperience`, `experience`, `linkedin`, `github`, `portfolio`, `summary`.
- **Preferences & Compensation (12):** `preferredLocations` (chips + `Other`), `preferredWorkMode`, `currentSalary`, `currentFixedSalary`, `currentSalaryCurrency`, `expectedSalary`, `expectedFixedSalary`, `expectedSalaryCurrency`, `salaryNegotiable`, `noticePeriod`, `noticePeriodDays`, `servingNoticePeriod`, `lastWorkingDay`, `earliestStartDate`, `willingToRelocate`, `willingToTravel`, `shiftPreference`.
- **Authorization & Voluntary Disclosures (11):** `workAuthStatus`, `requireSponsorship`, `visaType`, `legallyAuthorized`, `securityClearance`, `previouslyEmployedHere`, `hasRelativesHere`, `genderIdentity`, `veteranStatus`, `disabilityStatus`, `raceEthnicity` (`autofillEligible: false` for voluntary disclosures in canonical registry).
- **Vault & Docs (10):** `q_why_hire`, `q_why_company`, `q_achievement`, `q_challenge`, `customSnippets`, `uploadedDocs` (`masterResume_doc`, `edu10_doc`, `edu12_doc`, `eduGrad_doc`, `eduPG_doc`, `eduPhD_doc`), `resumeDraft`, `coverLetterDraft`, `otherDocuments`.

---

## 6. Data Architecture, Synchronization & API Mapping

```text
[Website UI] <--> [localStorage + IndexedDB (Docs)] <--> [shared-shell.js]
                                                               |
                     +-----------------------------------------+-----------------------------------------+
                     v                                                                                   v
         [Render Backend (84 /api/* endpoints)]                                              [Browser Extension]
         - /api/profile (GET/POST/DELETE/export)                                             - background.js (MV3)
         - /api/tracker (GET/POST)                                                           - sidepanel.js (Copilot)
         - /api/plans, /api/subscription, /api/usage                                         - content.js (Autofill)
         - /api/usage/authorize|complete|release
         - /api/ats/analyze, /api/resume/generate, /api/cover-letter/generate
         - /api/create-order, /api/verify-payment, /api/payment/reconcile
                     |
                     v
         [PostgreSQL / Supabase (RLS + Fail-Closed)]
```

**Preservation Contract (Critical DOM IDs & Functions):** Redesign must preserve `requireAuth()`, `renderNav()`, `loadProfile()`, `saveProfile()`, `calcCompleteness()`, `loadApplications()`, `syncApplications()`, `JobXApplyCheckout`, `JobXApplyReceipt`, `JobXApplyPaywall`, and all `f-*` input IDs on `profile-setup.html` until migrated.

---

## 7. Free and Pro Feature Matrix (Verified Against `backend/plan-catalog.js` `v2026-11-v3`)

| Capability | Free (`₹0` forever) | Pro (`₹199 / 30 days`, no auto-renew) |
|---|---|---|
| Basic Autofill & All Portals | Unlimited | Unlimited |
| Application Tracker | Unlimited | Unlimited |
| Existing Document Attachment | Unlimited | Unlimited |
| ATS / JD Analyses | 10 / 30-day period | Unlimited |
| Resume PDF Generations | 5 / period (max 2 JD-tailored) | Unlimited |
| Cover Letter Generations | 5 / period (max 2 JD-tailored) | Unlimited |
| Saved Resume Drafts | 2 | 25 |
| Resume Templates | 2 (`F01`, `E01`) | All 6 (`F01–F03`, `E01–E03`) |
| Cover Letter Templates | 1 (`01`) | All 10 (`01–10`) |
| Editable LaTeX Export & Adv. Analytics | No | Yes |

---

## 8. Existing Bugs, Discrepancies & Redesign Risks

| Severity | Affected Page | Finding | Root Cause |
|---|---|---|---|
| **High** | `frontend/autofill-lab.html` | Fails to load live portal maps in production | Hardcoded `http://localhost:8787/api/maps` (line 279) instead of `SYNC_API` |
| **Medium** | `frontend/settings.html` | Displays stale `Autofills: X/10` counter | Line 655 falls back to `af.limit || 10` instead of checking `af.unlimited` |
| **Medium** | `frontend/extension-setup.html` | Exposes `SIMULATE EXTENSION PAIRING` button | Dev/test button (`#simulate-pair-btn`) left visible in production HTML |
| **Medium** | `frontend/style-glass.css` vs `profile-setup.html` | Visual system split | `profile-setup.html` uses Charcoal V2 (`#141619`), all other pages use Navy Glass (`#0B1020`) |
| **Low** | `frontend/salary-calculator.html` | Static benchmarks presented as market reality | Hardcoded `SALARY_BENCHMARKS` object without external data disclaimer |

---

## 9. Design Mapping & Reusable Component Recommendations

- **Target Design System Mapping:** Replace `#0B1020` glassmorphism and `JetBrains Mono` form labels with a soft neutral light canvas (`#F7F8FA` / `#FFFFFF` cards, or optional dark toggle), refined sans-serif hierarchy (`Inter` / `Plus Jakarta Sans`), persistent collapsible left sidebar, selective pastel accent surfaces, and SVG segmented/striped charts on Dashboard & Tracker Analytics.
- **Reusable Component Library to Extract:** `AppShell` (sidebar + top bar), `MetricCard`, `StatusPill`, `FormField`, `TagInput`, `FileDropzone`, `DataTable`, `KanbanBoard`, `ModalDialog`, `ToastBanner`, `DocumentStudioLayout` (shared by Resume Studio & Cover Letter Studio), `EmptyState`.
- **Priority Grouping:**
  - *Essential Before Redesign:* Fix `autofill-lab.html` `SYNC_API`, fix `settings.html` unlimited autofill text, hide `#simulate-pair-btn` in production.
  - *Essential During Redesign:* Unify `style-glass.css` and `profile-setup.html` tokens into one shared design system, replace `renderNav()` with persistent sidebar, preserve all JS/DOM contracts.
  - *Optional Future:* Live salary benchmark API integration, server-side Pro PDF rendering.

---

## 10. Unverified Areas & Final Confirmation

- **Unverified:** Live browser rendering across `1440px`, `1920px`, `1366px`, `768px`, and `390px` viewports (all findings above are from direct source-code inspection).
- **Strict Compliance Confirmed:** No application files (HTML, CSS, JS, backend, extension, or DB) were modified; nothing was committed, pushed, or deployed.
