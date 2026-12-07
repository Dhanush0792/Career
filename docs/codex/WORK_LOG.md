# Work log

## 2026-12-07 — Browser extension workspace redesign

- Reviewed the extension product brief and the repository copy of the Claude prototype. Rebuilt the toolbar popup around Quick Autofill and the browser side panel. Reused the official logo and JobXApply palette, packaged Geist, and added short state transitions with reduced-motion support.
- Reorganized Apply, Resumes, Tracker, Profile and Settings around real browser context. Connected the match estimate, PDF preview, generated and existing PDF selection, editable cover letter, field review and plan usage to extension and server operations. Kept detailed editing and account flows linked to the website.
- Separated text autofill and explicit document selection in the workspace. Confirmed submission updates an existing tracker record while preserving advanced statuses. The popup uses the browser gesture to open the native panel and identifies trusted JobXApply tabs for pairing. Manifest permissions and production infrastructure were untouched.
- PASS — extension verifier 104/104 and monetization 49/49. The isolated Chrome and Edge package builds included the workspace modules and local font. Unpacked Chromium and Edge verified native side-panel launch, autofill, no portal submission, PDF preview/download/attachment, existing-file protection, cover letter, tracker, keyboard navigation, reduced motion and zero horizontal overflow from 320 to 600 px. Axe reported no violations in the scanned popup and panel views. A separate Edge check confirmed that existing profile data survives persona creation and unset screening answers survive a save.
- NOT VERIFIED — real recruitment portal coverage, hosted Google sign-in and production synchronization. The extension continues to use the existing website draft library and editor for long-form document work.

## 2026-12-07 — Document intelligence and Resume Studio integration

- Shared the PDF, DOCX and TXT extraction path across Career Profile and ATS. Fixed lost section boundaries and date association, added ordered import review with independent record selection, and routed ATS handoff through the same review. Chrome verified selective DOCX import, separate employment records, grades, repeat import without duplicates and authenticated local persistence.
- Made the website resume engine authoritative for browser and Node. Fixed saved-draft selection, isolated ATS imports, locally detected stale revisions and preserved grades, languages, custom data and achievements. File-backed profile saves now wait for persistence before acknowledging an updated revision.
- Wired the extension popup and side panel to the existing authenticated PDF route and entitlement rules. The local MV3 fixture generated an export from an authorized profile, selected the intended resume input and rejected stale pages and existing files. Portal upload and submission were outside the fixture.
- PASS — Resume and API 48/48 on five consecutive runs, backend 54/54, monetization 49/49, parsing 18/18 and extension 104/104. Inspected synthetic website and extension PDFs and compared six generated A4 templates against all six compiled approved references.
- PARTIAL — The PDF renderer still differs in font metrics, wrapping and pagination and surfaces unsupported characters explicitly. Browser Axe flagged existing accessibility gaps. Hosted draft reuse, encrypted-profile export, field-level corpus metrics and extension ATS and cover-letter consolidation remain open. Production still serves Resume Studio engine v2. Local work uses v4. Production verification was read-only.
- Start the next stage by running equivalent synthetic content through the six references and a Unicode-capable renderer. Use the results to choose the shared export path, then continue with authenticated revisioned drafts and the remaining parser integrations. [Resume Builder report](../JOBXAPPLY_COMPLETE_RESUME_BUILDER_RECONSTRUCTION_REPORT.md) · [Document intelligence report](../JOBXAPPLY_UNIFIED_DOCUMENT_INTELLIGENCE_REPORT.md).

## 2026-12-06 — Reference user panel migration

- Owner approved `JobXApply panel.html` for the remaining workspace. Mapped the reference to the existing routes and preserved Dashboard and Tracker source.
- Migrated Career Profile navigation and readiness, the document studio galleries and previews, and the ATS score presentation. Adapted Settings, Find Jobs, Salary Guide, Autofill Lab, Extension Setup, Help and signed-in Pricing using the workspace shell and reference components. All 99 Career Profile field IDs remain.
- Fixed the Career Profile dependency startup failure and deep-link history, Cover Letter Studio workspace visibility and zoom, ATS JD file validation, Find Jobs sample overlay and listing link, and signed-in Pricing initialization. Kept entitlement, payment and production settings intact.
- PASS — local Chrome profile persistence, document previews and Resume PDF downloads, ATS technical PDF and nontechnical DOCX plus invalid article rejection, Tracker persistence and status, Dashboard route, Settings data export, and command palette. Resume suite 39/39, extension suite 104/104, parsing fixture assertions 16/16.
- PARTIAL — full reference, accessibility and browser workflow acceptance. Resume and Cover Letter checks used synthetic local records. Hosted OAuth, cross-device sync, installed extension pairing, payment history and receipt flows remain unverified. See [the migration report](../JOBXAPPLY_REFERENCE_PANEL_MIGRATION_REPORT.md) for the route matrix, screenshots and exact follow-up items.

## 2026-12-06 — Resume Studio draft recovery

- Netlify served the exact committed `28dd983` Resume Studio HTML and v2 resume engine after accounting for local line endings. The fetched Career Profile HTML had a different raw hash. Render health passed and provided no revision. Production authenticated behavior remains NOT VERIFIED.
- Reproduced dropped descriptions from empty bullet arrays, a legacy experience placeholder overriding the profile, duplicate CGPA scales, stale availability text and profile skill groups overriding draft skills. Updated both byte-identical engine copies and versioned the browser script URL. Kept deliberate empty sections and explicit skill groups. Recovery requires source records when the saved draft contains only a placeholder.
- PASS — `node backend/resume-builder-test-suite.js` finished 39/39 on rerun, including locally authenticated API calls. The first run had one profile-normalization assertion failure that did not recur. The suite now writes its PDF samples to a temporary directory by default.
- PASS — `node extension/test-verifier.js`, 104/104. Chrome fixtures exercised fresh desktop and legacy mobile drafts, save, reload and download using mocked profile and export transport with real frontend and PDF engine code. Both one-page downloads passed visual and extracted-text inspection. No page errors or horizontal overflow observed.
- PARTIAL — Axe flagged ARIA child relationships, contrast, scroll-region focus and unnamed selects in the fixture. The fixture omits the authenticated workspace shell. An authenticated production retest remains pending deployment approval.

## 2026-12-06 — Project knowledge setup

- Inspected main at `28dd983`, origin, deployment config, app entry points, schemas, reference sources, historical reports and test entry points. Created the Codex docs and root instructions.
- Preserved pre-existing modifications in `frontend/ats-checker.html`, `frontend/cover-letter.html`, `frontend/resume-builder.html` and `frontend/shared-shell.js`, plus the untracked ATS repair report. Both approved HTML reference copies have the same SHA-256.
- PASS — `node extension/test-verifier.js`, 104 local checks. This does not exercise a real browser or marketplace package.
- PASS — `node backend/parsing-eval-suite.js`, exit 0 on its local fixtures. The owner's ATS inputs were not exercised.
- PARTIAL — `node backend/resume-builder-test-suite.js` reached passing assertions, then aborted with EPERM writing to a hard-coded Antigravity PDF directory. Output PDFs and the remaining tests were not verified.
- PASS — Netlify homepage returned HTTP 200 and Render `/api/health` reported healthy on public read-only requests.
- A distinct untracked `JobXApply panel.html` appeared during setup. It was preserved. Its approval status is unverified.
- Authenticated workflows, hosted configuration and deployed revision parity remain NOT VERIFIED.
- First proposed implementation task after owner approval is to establish deployed revision parity and reproduce Resume Studio failures with a legacy and a fresh draft. Then trace profile mapping through preview and exported PDF.
