# Feature registry

Status describes the local source. Implemented means an entry point and implementation exist. End-to-end and deployed behavior require separate verification.

| Feature | Status and source |
| --- | --- |
| Account | Implemented source paths for Google OAuth, onboarding, session and sync in `auth*.html`, `onboarding.html`, `shared-shell.js` and `sync-server.js`. Legal acceptance, export, deletion and acquisition collection have backend paths. Check OAuth, acceptance persistence, session revocation, export completeness and Auth deletion with a disposable account. |
| Dashboard | Implemented source paths in `dashboard.html` and `workspace-analytics.js` for metrics, trends, pipeline, conversion, heatmap, Needs Attention, plan usage and shared readiness. Verify actual inputs, freshness and field focus in the browser. |
| Career Profile | Implemented editor in `profile-setup.html` and shared canonical/sync handling. Covers identity/contact, education, jobs/internships, projects, skills, certifications, links, documents, screening, preferences, authorization, availability and persona. Verify current and legacy records survive refresh and extension sync. |
| Resume Studio | Implemented source paths in `resume-builder.html`, `assets/js/resume-studio.js`, `assets/js/resume-engine.js` and backend resume services. Structured Fields, Visual, LaTeX, live preview, scoped drafts, profile sync and PDF export have code paths. Six IDs are cataloged. Verify draft reload, restrictions and output against the approved references. |
| ATS Checker | Partial pending reported accuracy defects. `ats-checker.html` and `assets/js/parsing/` handle document extraction, classification, taxonomy, matching, scoring and diagnostics. Verify resume PDF/DOCX and pasted or uploaded JD, role-specific mandatory/preferred/alternative requirements, layout, bullets, metrics, summaries and recommendations across technical and nontechnical roles. This is a deterministic compatibility estimate. |
| Cover Letter Studio | Implemented manual editor, templates, preview, export and profile integration in `cover-letter.html` and backend document services. Verify the current dirty working copy with an authenticated user. |
| Application Tracker | Implemented table, Kanban, analytics, CRUD, status changes, search/filter and CSV in `tracker.html`, with shared sync and `/api/tracker`. Verify extension handoff and persistence with approved test records. |
| Extension | Implemented MV3 context extraction, matching, document preparation, form fill and tracker integration. Local logic verifier passed. Marketplace listing, official allowlist and real portal behavior need evidence. |
| Find Jobs | Experimental sample preview with a Launching Soon overlay in `jobs.html`. `routes-jobs.js` exists. Live aggregation is unavailable from the current surface. |
| Salary Guide and Autofill Lab | Calculator and lab surfaces exist in `salary-calculator.html` and `autofill-lab.html`. The lab requests portal maps. Treat these as tools and demos pending data provenance and live workflow verification. |
| Setup, support and settings | `extension-setup.html`, `contact.html`, `settings.html` and backend feedback flows exist. Verify pairing, support delivery and account actions end to end. |
| Public, blog and legal | Static landing, product, pricing, blog and legal pages under `frontend/`. Legal configuration depends on operator disclosures. |
| Admin and analytics | `frontend/admin/`, `assets/js/analytics.js` and backend access, reporting, audit, analytics, acquisition and configuration paths exist. Privileged and telemetry workflows require environment-specific checks. |
| Payments and plans | Razorpay orders, payments, webhooks, refunds, receipts, usage and entitlements have server-side paths. Public checkout is owner-gated. Live payment configuration and UI need verification. |

Free is ₹0 with unlimited basic autofill. Pro is ₹199 for 30 days prepaid with no auto-renewal. Use the catalog's structured limits and server enforcement for quotas and restrictions. Manual website resume and cover letter creation are distinct from automated extension JD tailoring.
