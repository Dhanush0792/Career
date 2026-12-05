# JobXApply — Complete User Workspace UX Reconstruction Plan

**Date:** 2026-12-05  
**Baseline Viewport:** `1366 × 768` (plus `1440 × 900`, `1920 × 1080`, `390 × 844`)  
**Visual Authority:** Owner-approved Claude `Geist` designs (`jobxapply-final/jobxapply/site/`) **+ `DEMO_DESIGN.html` Workspace Blueprint**  
**Workflow & Density References:** Linear (compact sidebar/headers), Stripe (clean forms/hierarchy), Raycast (grouped settings), Huntr (pipeline workspace), Teal (dual-pane document studio), Notion (progressive disclosure)

---

## 1. Phase A Discovery & Root-Cause Analysis

### 1.1 Playwright Baseline Audit (`1366 × 768`)
Executed headless Chrome (`channel: 'chrome'`) across all 14 workspace-accessible routes with seeded `jxa_token` (`scratch/baseline_shots/baseline_metrics.json`):

| Page | Final URL | Sidebar | Topbar | Hero H | `h1` Size | `<main>` | `overflowX` | Baseline Screenshot |
|---|---|---|---|---|---|---|---|---|
| `dashboard.html` | `/dashboard.html` | `248px` | `64px` | `164px` | `34px` | No | No | `scratch/baseline_shots/dashboard.png` |
| `profile-setup.html` | `/profile-setup.html` | `248px` | `64px` | `136px` | `28px` | No | No | `scratch/baseline_shots/profile-setup.png` |
| `tracker.html` | `/tracker.html` | `248px` | `64px` | `133px` | `26px` | No | No | `scratch/baseline_shots/tracker.png` |
| `jobs.html` | `/jobs.html` | `248px` | `64px` | `155px` | `26px` | No | No | `scratch/baseline_shots/jobs.png` |
| `resume-builder.html` | `/resume-builder.html` | `248px` | `64px` | `133px` | `26px` | Yes | No | `scratch/baseline_shots/resume-builder.png` |
| `ats-checker.html` | `/ats-checker.html` | `248px` | `64px` | `106px` | `48px` | No | No | `scratch/baseline_shots/ats-checker.png` |
| `cover-letter.html` | `/cover-letter.html` | `248px` | `64px` | `131px` | `26px` | No | No | `scratch/baseline_shots/cover-letter.png` |
| `salary-calculator.html` | `/salary-calculator.html` | `248px` | `64px` | `135px` | `28px` | No | No | `scratch/baseline_shots/salary-calculator.png` |
| `autofill-lab.html` | `/autofill-lab.html` | `248px` | `64px` | `154px` | `26px` | No | No | `scratch/baseline_shots/autofill-lab.png` |
| `extension-setup.html` | `/extension-setup.html` | `248px` | `64px` | `154px` | `26px` | No | No | `scratch/baseline_shots/extension-setup.png` |
| `settings.html` | `/settings.html` | `248px` | `64px` | `133px` | `26px` | No | No | `scratch/baseline_shots/settings.png` |
| `apply-sandbox.html` | `/jobs.html` *(redirect)* | `248px` | `64px` | `155px` | `26px` | No | No | `scratch/baseline_shots/apply-sandbox.png` |
| `contact.html` | `/contact.html` | `248px` | `64px` | `0` *(uses `.ph`)* | `52px` | Yes | No | `scratch/baseline_shots/contact.png` |
| `privacy-terms.html` | `/privacy-terms.html` | `248px` | `64px` | `0` *(uses `.ph`)* | `52px` | Yes | No | `scratch/baseline_shots/privacy-terms.png` |

### 1.2 Confirmed Root Causes
1. **Oversized Chrome & Marketing Banners:** Every workspace page currently stacks a `64px` topbar + a `106–164px` `.jxa-hero` / `.dash-hero` marketing banner (`170–228px` before content begins). On `resume-builder.html` and `cover-letter.html`, a second legacy marketing heading (`TARGET YOUR ATS RESUME` / `TARGET YOUR COVER LETTER`) sits directly below `.jxa-hero`, pushing the actual editor below `768px`.
2. **Shell Dimension Drift:** `workspace-design.css` uses `248px` sidebar and `64px` topbar instead of the productivity target (`220px` expanded / `60px` collapsed sidebar, `52px` topbar).
3. **Oversized Headings:** `dashboard.html` (`34px`), `ats-checker.html` (`48px`), and signed-in `contact.html` / `privacy-terms.html` (`52px`) use marketing display sizes instead of compact `22–26px` workspace headings.
4. **Missing Semantic Landmarks:** 11 of 14 pages lack `<main class="jxa-main">`.
5. **Page-Level Layout Bottlenecks:**
   - `tracker.html` stacks hero + 4 KPIs + Donut card + filter bar above the table, pushing tracked applications off the `768px` fold.
   - `settings.html` stacks all categories vertically without section tabs, burying Passcode Encryption, Sync, Data Export, and Account Deletion.
   - `apply-sandbox.html` unexpectedly redirects to `/jobs.html`.
   - `contact.html` and `privacy-terms.html` retain their `52px` public `.ph` marketing hero when rendered inside the authenticated workspace sidebar.

---

## 2. Project Skills Status (`.agents/skills/`)
All 6 focused project skills are verified in place and aligned with this plan:
- `jobxapply-design-system` — Approved Claude `Geist` tokens (`#0A2540`, `#33465C`, `#F6F9FC`, `#FFFFFF`, `#E3E8EE`, `#635BFF`, `#15BE53`, `#FF8A3D`), no marketing banners in workspace.
- `jobxapply-ux-planning` — `1366×768` viewport budget (`<= 150px` total chrome above primary content), progressive disclosure, honest empty/offline states.
- `jobxapply-layout-engineering` — `220px` / `60px` sidebar, `52px` topbar, `20px 24px 36px` padding, `40px` inputs, `36–40px` buttons, `<main class="jxa-main">` landmark.
- `jobxapply-functional-integration` — Preserves Supabase OAuth, PostgreSQL sync, canonical profile, extension pairing, resume/ATS/cover-letter engines, and Razorpay entitlements.
- `jobxapply-browser-qa` — Playwright + `@axe-core/playwright` verification matrix across `1366×768`, `1440×900`, `1920×1080`, `390×844`.
- `jobxapply-regression-verification` — `npm test` + security/SEO checks + per-page evidence classification (`PASS`/`FAIL`/`PARTIAL`/`BLOCKED`/`NOT VERIFIED`).

---

## 3. Proposed Shared Application Shell (`shared-shell.js` + `workspace-design.css`) — `DEMO_DESIGN.html` Integration
Incorporating the exact visual language, motion, and component grammar of `DEMO_DESIGN.html` while keeping `1366×768` productivity ergonomics:
- **Design Tokens (`DEMO_DESIGN.html` + `Geist`):**
  - `--ink: #0A2540`, `--mut: #33465C`, `--soft: #5F7089`, `--l: #F6F9FC`, `--hair: #E3E8EE`, `--ind: #635BFF`, `--ok: #15BE53`, `--or: #FF8A3D`, `--rose: #F2467C`
  - Fonts: `"Geist", system-ui, -apple-system, "Segoe UI", sans-serif` + `"Geist Mono", ui-monospace, monospace`
  - Easing: `--out: cubic-bezier(.2, 1, .2, 1)` (`prefers-reduced-motion: reduce` disables reveals/stroke animations).
- **Sidebar (`220px` expanded / `60px` collapsed, `#FFFFFF`, `1px solid #E3E8EE`, smooth `.45s` grid transition):**
  - Brand mark (`JobXApply`) + collapse toggle (`<`).
  - Grouped links (`Workspace`, `Career Tools`, `Browser Tools`, `Account & Support`) with `#EDEBFF` background, `#635BFF` text, and `3px` left accent bar (`.ni.on`).
  - Compact bottom **Plan Card (`.pl`)** with subtle warm/lavender radial tint, `Free / Pro` plan label, usage meter bar (`.bar3`), and `Upgrade` link (never an oversized dark marketing block).
- **Topbar (`52px` sticky, `rgba(246,249,252,.85)` with `backdrop-filter: blur(12px)`, `1px solid #E3E8EE`):**
  - Left: Mobile drawer button + **`Ctrl K` Command Search bar (`.srch`)** opening a quick-jump command palette (`#cp`) across pages, applications, and actions.
  - Right: Pulsing green **`Synced` status pill (`.pill`)** (reflecting real sync/extension state), Plan badge, and gradient user avatar (`.av`) with Account menu (`Profile`, `Settings`, `Sign out`).
- **Workspace Page Header (`.hd`, compact `56–72px`, ZERO `.jxa-hero` banners):**
  - Left: `24–28px` (`font-weight: 400`, `letter-spacing: -0.03em`) `<h1>` + optional 1-line muted subtitle (`13.5px`).
  - Right: Primary `#635BFF` pill CTA (`.btn`, `36px` height, `border-radius: 99px`) + secondary outline pill (`.btn.o`).
- **Bento Cards & Motion (`.g` 12-col grid, `.cd` cards):**
  - `border-radius: 16px`, `padding: 20px`, `box-shadow: 0 0 0 1px var(--hair), 0 14px 30px -24px rgba(50,50,93,.35)`.
  - IntersectionObserver `.cd.rev` entrance reveal, animated SVG `.dr` sparkline/chart draws, interactive `#tip` floating tooltip, `.seg` segmented pill switches, and `#md` accessible modal.
- **Landmark:** Every page wraps workspace content in `<main class="jxa-main">`.

---

## 4. Page-by-Page Specification

### 4.1 `dashboard.html` — Overview *(Directly aligned with `DEMO_DESIGN.html`)*
- **Purpose:** Operational command center of live applications, pipeline analytics, profile readiness, and sync health.
- **Primary / Secondary Actions:** `+ Log application`, `Import resume`, `4w | 12w` chart toggle, `Export`.
- **Problems:** `164px` `.dash-hero` + `34px` `h1` + extra action row consumes `230px` before KPIs; missing `<main>`.
- **Proposed Layout (`DEMO_DESIGN.html` 12-Col Bento Grid, Real Data Only):**
  - Compact `.hd` header (`Good morning, <Name>` + 1-line summary + `Import resume` & `+ Log application` pills)
  - **4 KPI Sparkline Cards** (`Applications`, `Active pipeline`, `Interviews`, `Offers`) with animated `.dr` SVG sparklines & hover tooltips
  - **Row 2 (`8 + 4` cols):** `Applications over time` (`4w | 12w` `.seg` toggle, smooth cubic-bezier area chart) + `Pipeline by stage` (interactive SVG donut)
  - **Row 3 (`4 + 4 + 4` cols):** `Profile readiness` (gradient SVG ring + actionable checklist) + `Conversion funnel` (`.fn` horizontal bars) + `Plan usage` (`.bar3` real quota meters)
  - **Row 4 (`6 + 6` cols):** `16-week activity heatmap` (`.heat` hoverable day cells) + `Needs attention` (`.up` follow-ups)
  - **Row 5 (`12` cols):** Dark `#0A2540` `Sync & extension` live console (`.cons`) showing real PostgreSQL sync, extension connection, and profile completeness events
  - Compact `Career Toolkit` quick-launch strip.
- **Desktop / Mobile / Scroll:** KPIs + charts visible above `768px`; responsive 1-column stack below `960px`; single document scroll.
- **Dependencies & Acceptance:** **100% real data** from `loadApplications()`, `loadProfile()`, `calcCompleteness()`, `/api/subscription`, and extension status (no `seedApps()` mock data in production); `<main>`; zero console errors.

### 4.2 `profile-setup.html` — Career Profile *(Phase E Pilot)*
- **Purpose:** Maintain the canonical master profile used by autofill, resumes, and cover letters.
- **Primary / Secondary Actions:** `Save Profile` (auto-save + explicit status) / `Import Resume (PDF/DOCX)`, `Switch/Create Profile`, `Export JSON`.
- **Problems:** `136px` `.jxa-hero` + `28px` `h1` + right rail pushes lower form fields down; missing `<main>`.
- **Proposed Layout:** Compact `.jxa-page-bar` (`Career Profile` + profile selector + sync status + `Save`) → sticky horizontal pill section tabs (`Personal`, `Education`, `Experience`, `Projects`, `Skills`, `Certifications`, `Documents`, `Preferences & Auth`) → 2-column workspace (`Left: 2-column compact form cards with first inputs visible above y=260px`, `Right: compact Readiness % ring + Resume Import card`).
- **Desktop / Mobile / Scroll:** First editable fields (`Full Name`, `Email`) immediately visible at `1366×768`; 1-column form below `720px`; single document scroll.
- **Dependencies & Acceptance:** Canonical `#f-*` IDs, `loadProfile()`, `saveProfile()`, `openDocsDB()`, `calcCompleteness()`, `assets/js/parsing/*`.

### 4.3 `tracker.html` — Application Tracker *(Directly aligned with `DEMO_DESIGN.html`)*
- **Purpose:** Log, filter, and update job applications across Table, Kanban, and Analytics views.
- **Primary / Secondary Actions:** `+ Log application` / Search, Status filter, `Table | Kanban | Analytics` `.seg` toggle, `Export CSV`.
- **Problems:** `.jxa-hero` (`133px`) + 4 KPIs + Donut card push the actual Table/Kanban below `768px`; missing `<main>`.
- **Proposed Layout (`DEMO_DESIGN.html` `#tracker` View, Real Data Only):**
  - Compact `.hd` header (`Application tracker` + `+ Log application` pill)
  - **6 compact stat strip cards** (`Total`, `Saved`, `Applied`, `Interview`, `Offer`, `Rejected`)
  - Compact pill toolbar (`Search` input, `All stages` select, `Table | Kanban | Analytics` `.seg` control, `Export CSV` button)
  - **Immediate Workspace (`Table` / `Kanban` / `Analytics`):**
    - `Table`: sortable status pills, company/role/portal/date/link, inline stage selector
    - `Kanban`: 5-stage drag-and-drop columns (`.kbn`, `Saved`, `Applied`, `Screening`, `Interview`, `Offer`) with live drag-drop status persistence
    - `Analytics`: Portal ROI horizontal bars + stage breakdown donut
- **Desktop / Mobile / Scroll:** Table/Kanban immediately visible at `1366×768`; horizontal-safe card list on `390×844`.
- **Dependencies & Acceptance:** Real `loadApplications()`, `addApplication()`, `updateApplicationStatus()`, `deleteApplication()`, `safeUrl()`, CSV export modal.

### 4.4 `jobs.html` — Find Jobs
- **Purpose:** Search/filter job opportunities and save/tailor directly to Tracker.
- **Primary / Secondary Actions:** Search jobs / Filter by role & location, `Save to Tracker`.
- **Problems:** `155px` `.jxa-hero` eats top space; missing `<main>`; honest sample-preview notice should be compact.
- **Proposed Layout:** Compact `.jxa-page-bar` (`Find Jobs` + `Sample Preview` badge) → compact search & filter bar → 2-column master-detail list (compact job cards left, selected job details + `Save to Tracker` right).
- **Dependencies & Acceptance:** Preserves existing job search/filter & tracker save logic with honest scope notice.

### 4.5 `resume-builder.html` — Resume Studio
- **Purpose:** Configure, edit, and export ATS-ready A4 PDF/LaTeX resumes.
- **Primary / Secondary Actions:** `Download PDF` / `Export LaTeX`, `Choose Template (F01–F06, E01–E04)`, `Sync from Profile`.
- **Problems:** `133px` `.jxa-hero` PLUS duplicate `TARGET YOUR ATS RESUME` (`~180px`) pushes the editor off-screen.
- **Proposed Layout:** Remove both marketing banners; compact `.jxa-page-bar` (`Resume Studio` + Template selector pill + `Sync Profile` + `Download PDF`) → **Side-by-side Dual-Pane Studio** (`Left: tabbed section editor`, `Right: live A4 paper preview` with independent scroll).
- **Dependencies & Acceptance:** `resume-engine.js`, `resume-studio.js`, `escHtml()`, all 10 templates, entitlement/quota checks.

### 4.6 `ats-checker.html` — ATS Checker
- **Purpose:** Compare resume PDF/DOCX against a job description and review keyword/format gaps.
- **Primary / Secondary Actions:** `Analyze Compatibility` / `Paste JD` or `Upload JD`, `Upload Resume`, `Send to Resume Studio`.
- **Problems:** Workspace mode uses `106px` `.jxa-hero` with `48px` `h1`; missing `<main>`. *(Keep logged-out public `.ph-ats` + `claude-nav.js` intact.)*
- **Proposed Layout:** In workspace mode, compact `.jxa-page-bar` (`ATS Checker` + scan quota pill) → full-width 2-card top input (`Target Role & JD` + `Resume Dropzone`) → full-width `#635BFF` `Analyze Compatibility` button → results grid below.
- **Dependencies & Acceptance:** `pdf.js`, `mammoth`, `assets/js/parsing/*`, `/api/ats/analyze`, dual public/workspace nav.

### 4.7 `cover-letter.html` — Cover Letter Studio
- **Purpose:** Create, save, edit, and export tailored cover letters.
- **Primary / Secondary Actions:** `Generate / Download PDF` / `Create New | Saved Cover Letters` toggle, `Save Draft`.
- **Problems:** `131px` `.jxa-hero` PLUS duplicate `TARGET YOUR COVER LETTER` banner pushes controls down; missing `<main>`.
- **Proposed Layout:** Remove duplicate marketing heading; compact `.jxa-page-bar` (`Cover Letters` + `Create New | Saved` segmented pill + `Download PDF`) → **Side-by-side Dual-Pane Studio** (`Left: Target Company, Role, Tone, Template, JD Keywords`, `Right: Live Paper Preview`).
- **Dependencies & Acceptance:** Template gating (`01` Free, `02+` Pro), saved letters CRUD, quota checks.

### 4.8 `salary-calculator.html` — Salary Guide
- **Purpose:** Benchmark compensation percentiles and generate counter-offer email scripts.
- **Primary / Secondary Actions:** `Calculate Benchmark` / `Copy Counter-Offer Script`.
- **Problems:** `135px` `.jxa-hero` in workspace mode; missing `<main>`. *(Keep logged-out public nav intact.)*
- **Proposed Layout:** Compact `.jxa-page-bar` → 2-column workspace (`Left: Role, Level, Location, Offer inputs`, `Right: SVG Percentile Bar + Take-Home Summary + Tabbed Counter-Offer Scripts`).
- **Dependencies & Acceptance:** US & India benchmark formulas, dual public/workspace nav.

### 4.9 `autofill-lab.html` — Autofill Lab
- **Purpose:** Inspect portal CSS selector maps and test profile field coverage.
- **Primary / Secondary Actions:** `Select Portal` / `Edit Missing Profile Fields`.
- **Problems:** `154px` `.jxa-hero`; missing `<main>`.
- **Proposed Layout:** Compact `.jxa-page-bar` (`Autofill Lab` + Coverage `%` ring pill) → 3-column structured workspace (`Portal List` | `Field Mappings Table` | `Resolved Profile Values`).
- **Dependencies & Acceptance:** `/api/maps`, canonical field resolution.

### 4.10 `extension-setup.html` — Browser Extension
- **Purpose:** Download extension ZIP, follow browser install steps, and pair with 6-digit code.
- **Primary / Secondary Actions:** `Download ZIP` & `Copy Pairing Code` / `New Code`, Browser selector tabs.
- **Problems:** `154px` `.jxa-hero`; missing `<main>`; check dev-only `Simulate Extension Pairing` button visibility in production.
- **Proposed Layout:** Compact `.jxa-page-bar` (`Browser Extension` + live Connection Status pill + `Download ZIP`) → 2-column layout (`Left: Chrome/Edge/Brave/Opera/Arc/Firefox pill tabs + install steps`, `Right: CB-XXXXXX Pairing Card`).
- **Dependencies & Acceptance:** Pairing code API, extension status check, ZIP download; hide dev simulation on production hosts.

### 4.11 `settings.html` — Settings
- **Purpose:** Manage Account, Sync Passcode, Subscription/Quotas, Data Export, and Account Deletion.
- **Primary / Secondary Actions:** Category tabs (`Subscription & Quotas`, `Sync & Passcode`, `Privacy & Export`, `Danger Zone`).
- **Problems:** `133px` `.jxa-hero`; all sections stacked in one long page without category navigation; missing `<main>`.
- **Proposed Layout:** Compact `.jxa-page-bar` (`Settings` + Plan pill) → Raycast-style left/top category tabs + compact grouped setting cards so every control is 1 click away.
- **Dependencies & Acceptance:** Web Crypto passcode setup, `/api/subscription`, `/api/profile/export`, `DELETE /api/profile`.

### 4.12 `apply-sandbox.html`, `contact.html`, `privacy-terms.html` (Workspace Mode)
- **`apply-sandbox.html`:** Investigate why it redirected to `/jobs.html` and restore clean sandbox form testing inside the shared shell (or document if intentionally merged into `autofill-lab.html`).
- **`contact.html` & `privacy-terms.html` (when `jxa_token` is present):** Replace the `52px` `.ph` marketing hero with the compact `.jxa-page-bar` (`24px` `h1`) and `<main class="jxa-main">` while preserving the public Claude `.ph` when logged out.

---

## 5. Approval Gate (Phase D)
Per Section 6 & 14:
1. Review and approve this plan (`docs/JOBXAPPLY_USER_WORKSPACE_UX_PLAN.md`).
2. Next step after approval: **Phase E (Pilot Implementation)** — update the Shared Shell (`shared-shell.js` + `workspace-design.css`) and reconstruct **`profile-setup.html`** as the pilot, verify with Playwright + `@axe-core/playwright` at `1366×768`, `1440×900`, `1920×1080`, `390×844`, and present screenshots for pilot approval before updating the remaining 11 pages.
