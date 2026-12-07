# Reference panel migration

`JobXApply panel.html` is the approved reference for this migration. The application keeps its existing routes, shared shell, canonical data, document engines and entitlement services. The reference's sample data and routing are confined to the reference file.

| Live route | Reference component | Existing functionality | Migration status |
| --- | --- | --- | --- |
| Dashboard and Tracker | Completed dashboard, charts, table and board | Authenticated application metrics, readiness, management and sync | Source preserved. PASS route smoke, tracker save and reopen, Kanban, analytics and Dashboard readiness render |
| `profile-setup.html` | Coverage card, sticky section menu, two-column fields | Canonical profile, academics, experience, skills, credentials, Vault, screening, personas and sync | PASS local save, reopen, deep-link focus and layout widths. PARTIAL accessibility and cross-device QA |
| `resume-builder.html` | Target and template gallery, disclosure editor, preview well | Six approved templates, drafts, Fields, Visual, LaTeX, profile and exports | PASS six gallery controls and real local PDF downloads. PARTIAL full editor and entitlement matrix |
| `cover-letter.html` | Template tile grid, editor and preview well | Manual generation, recipient and profile fields, templates and exports | PASS template selection, draft screens and preview update. PARTIAL full export and persistence matrix |
| `ats-checker.html` | Input and upload cards, score ring, radar, evidence and chips | Public entry and authenticated analysis, existing parser and matcher | PASS technical PDF, nontechnical DOCX resume and JD, and article rejection. PARTIAL full diagnostic and entitlement matrix |
| `settings.html` | Account, usage, billing, privacy and data cards | Consent, subscription, payment receipts, export and deletion | PASS local Free subscription and data export. Other account actions and payment receipts NOT VERIFIED |
| `jobs.html`, `salary-calculator.html` | Shared cards, fields, results and empty states | Provider availability and filters, salary estimate calculator | PASS unavailable provider, no sample results and local salary calculation. Live provider NOT VERIFIED |
| `autofill-lab.html`, `apply-sandbox.html`, `extension-setup.html` | Shared cards, controls and status panels | Maps, isolated test form, installation, pairing and troubleshooting | PASS local map selection by keyboard and setup route smoke. Pairing and sandbox test workflow NOT VERIFIED |
| `contact.html`, `pricing.html` and dialogs | Shared forms, comparison table and dialog | Support, feedback and portal requests, plans and account actions | PASS route smoke. Feedback submission and dialogs NOT VERIFIED |
| `onboarding.html` and auth callback | Shared fields and cards where applicable | Acquisition, legal acceptance and auth routing | Discovery complete. Workflow QA pending |

## Career Profile field mapping

The page keeps the `#profile-form` field IDs and existing handlers. Personal Details retains `section-basics`; Education retains `section-academic`; Experience and Projects resolve to `section-experience`; Skills to `section-skills`; Certifications to `section-certifications`; Documents and Answers to `section-vault`; authorization to `section-screening`; Personas and security to `section-security`. The existing router also retains its legacy aliases and field-focus query parameters.

Scalar fields continue through the form extractor, the profile schema and the canonical registry. Structured imported projects, experience, achievements and languages retain their existing persona preservation path. Certifications, skills, snippets and document operations continue through the existing state and vault handlers. The coverage card reads the same readiness calculator used by Dashboard.

## Changes and evidence

- All 99 existing `f-*` Profile field IDs match the committed page. Profile opens and saves through the actual local API using a synthetic Google-session fixture, with reload verification across the six tested layout widths. Missing PDF.js no longer prevents profile startup. Import shows a separate dependency error when required.
- Resume thumbnails render the active profile through the approved template engine. Cover Letter uses catalog-aligned Free and Pro template labels and generates draft text from supplied role, company and profile facts. Removed sample identity and fabricated achievement defaults. Both studio layouts reuse the same reference styling.
- ATS uses the actual six score components. Fixed the JD upload's incorrect validator call and cleared stale results when input is invalid. PDF and DOCX parsing used the version-pinned browser libraries.
- Job Discovery no longer routes live results to a simulated application. When the provider is unavailable, the UI shows an honest empty state. Settings uses prepaid expiry language. Extension Setup distinguishes browser presence from synchronization and limits install instructions to the package's supported browser family. Signed-in Pricing now hosts the workspace shell and retains the checkout gate.
- Signed-in Pricing comparison reads the structured plan catalog. Browser verified the Free export and tailored limits at mobile width.
- PASS — Resume suite 39/39, extension verifier 104/104, parsing evaluation 16/16. Inline script syntax and Git whitespace checks passed. Browser evidence uses a temporary local backend and synthetic account, with external production services omitted.
- PASS — browser route smoke at 1920, 1440, 1366, 1024, 768 and 390 pixels for Dashboard, Tracker and the signed-in tools. Fixed overflow found at 1024 in Jobs and Salary Guide. Chrome loaded Geist and opened the command palette via Ctrl+K. Cover Letter disclosure responded to Enter.
- PARTIAL — Axe flagged contrast, redundant image alt text and accessible-name mismatch in the Career Profile fixture. Full browser zoom, accessibility and workflow acceptance across all routes remains open.

## Screenshots

- Career Profile [reference](<C:/Users/Desktop/.codex/visualizations/2026/12/06/01a24b54-4d52-7820-8d3a-77d464b48f7b/reference-profile-1366.png>) and [implementation](<C:/Users/Desktop/.codex/visualizations/2026/12/06/01a24b54-4d52-7820-8d3a-77d464b48f7b/implementation-profile-1366.png>).
- Resume Studio [reference](<C:/Users/Desktop/.codex/visualizations/2026/12/06/01a24b54-4d52-7820-8d3a-77d464b48f7b/reference-resume-1366.png>) and [implementation](<C:/Users/Desktop/.codex/visualizations/2026/12/06/01a24b54-4d52-7820-8d3a-77d464b48f7b/implementation-resume-1366.png>).
- Cover Letter Studio [reference](<C:/Users/Desktop/.codex/visualizations/2026/12/06/01a24b54-4d52-7820-8d3a-77d464b48f7b/reference-cover-1366.png>) and [implementation](<C:/Users/Desktop/.codex/visualizations/2026/12/06/01a24b54-4d52-7820-8d3a-77d464b48f7b/implementation-cover-1366.png>).
- ATS Checker [reference](<C:/Users/Desktop/.codex/visualizations/2026/12/06/01a24b54-4d52-7820-8d3a-77d464b48f7b/reference-ats-1366.png>) and [implementation](<C:/Users/Desktop/.codex/visualizations/2026/12/06/01a24b54-4d52-7820-8d3a-77d464b48f7b/implementation-ats-1366.png>).

## Release status

The work is local. Production was not changed. Continue the final acceptance stage with the remaining accessibility findings, installed extension pairing, cross-device profile sync, receipts and account actions on authorized isolated accounts. Owner approval is required before committing, pushing or deploying.
