# Resume Builder reconstruction

## What changed

- **PASS — Canonical model.** Node now imports the same `frontend/assets/js/resume-engine.js` used by the website. Grade scales, free-text language edits, availability, accomplishment sections and existing custom sections are carried into the model. The editor preserves metadata and IDs omitted by visible controls. The earlier legacy draft repairs for placeholders, empty bullets and duplicate grade scales remain covered.
- **PASS — Website draft handling.** The active draft is loaded by its stored identifier. The saved-drafts panel opens actual records. Editor switches and deletes no longer save the wrong content into another slot. Local saves detect observed stale revisions and let the user keep edits in a duplicate. ATS transfer opens an account-scoped draft. Save to Profile opens selective review. Profile refresh still offers an explicit content replacement and keeps studio layout settings.
- **PASS — Immediate profile reads.** File-backed profile saves previously returned before the queued rename completed. The save now waits for persistence before acknowledging the revision. The API suite checks that a normalization request immediately after save sees that revision without counting an export.
- **PASS — Targeted export and safe selection.** The popup and side panel call the existing server PDF endpoint. JD validation precedes quota reservation. The service uses the authorized saved profile and ranks supported skills without adding missing ones. Attach and download can reuse prepared bytes during the same job session. Attachment requires an unchanged page, one identifiable PDF resume field and an empty input. The extension reports local file selection, leaving upload confirmation to the portal.
- **PASS — Commercial checks.** The server uses the existing template, LaTeX and nested targeted-export allowances. It denies a Pro template to Free and denies a website-origin targeted request. Failed JD validation does not use an export. Local tests confirmed one successful targeted request counts once in each applicable allowance.
- **PARTIAL — Synchronization.** Browser drafts are account-scoped local records. The extension reads the authorized saved Career Profile from the existing API. Cross-device draft storage, opening a corresponding extension draft in the website, and targeted export from an encrypted server profile remain open.

## Six template comparison

Compiled all immutable references from `latex_code_demo` with Tectonic in a temporary directory and generated vector samples for all six IDs. All 12 outputs are A4 at 595.28 × 841.89 pt, with a 17.22 pt name and five reported link regions in each sample. Each pair uses different fixture content. The measurements cover geometry and fonts. Equivalent-content pagination remains open.

| Templates | Approved first name top | Local first name top | Fonts |
| --- | ---: | ---: | --- |
| F01, F03, E01, E03 | 45.12 pt | 46.04 pt | Latin Modern Roman in the references, Times in the vector output |
| F02, E02 | 45.30 pt | 45.59 pt | Latin Modern Sans in the references, Helvetica in the vector output |

**PARTIAL — Fidelity.** Restored the approved default 0.65-inch page margin and corrected baseline placement. The observed name top was previously 18.18–18.65 pt. Font metrics, spacing, exact line wrapping and pagination still differ. The vector renderer returns a recoverable error for characters outside its font encoding. The draft and HTML retain the original text.

## Verification

- PASS — `node backend/resume-builder-test-suite.js` 48/48 across five consecutive runs, `node backend/test-suite.js` 54/54, `node backend/monetization-test-suite.js` 49/49, `node backend/parsing-eval-suite.js` 18/18, and `node extension/test-verifier.js` 104/104.
- PASS — Chrome exercised import, persistence, preview, PDF download, draft save and reopen, stale-tab protection, and standalone import isolation after reload with an isolated local API. Inspected the generated page and extracted text. [Synthetic website PDF](<C:/Users/Desktop/.codex/visualizations/2026/12/06/01a24b54-4d52-7820-8d3a-77d464b48f7b/resume-import-browser.pdf>).
- PASS — The unpacked MV3 extension loaded a synthetic job, generated an authenticated F01 PDF through the same backend, selected the identified resume input, and rejected replacement, a missing resume field and a changed URL. Inspected the generated page and extracted text to confirm the supported skills and that the unsupported Python requirement was absent. Hosted authentication and portal upload confirmation remain unverified. [Synthetic extension PDF](<C:/Users/Desktop/.codex/visualizations/2026/12/06/01a24b54-4d52-7820-8d3a-77d464b48f7b/resume-extension-fixture.pdf>).
- PASS — Compiled a generated F01 LaTeX fixture using the cached Tectonic bundle and confirmed both the education and standalone achievements in extracted PDF text.
- PARTIAL — Resume Studio Axe findings included contrast, ARIA structure, landmarks and accessible names. Full editor-mode parity, every template entitlement permutation, and every supported portal remain open.
- Local microbenchmarks on a small synthetic profile, 100 iterations over six template IDs. Median and p95 were 0.05/0.29 ms for normalization, 0.04/0.19 ms for HTML preview and 0.14/0.35 ms for PDF generation. In the last browser run, the extension fixture took 69 ms to generate and receive a PDF, with 135 ms for the attachment and rejection checks combined. These timings exclude production network and peak load.

Changed `frontend/resume-builder.html` and its shared engine, `backend/db.js`, the Node PDF and API adapters, extension popup, side panel, background and attachment handlers, the extension packaging list and targeted regression suites.

## Deployment and next stage

Read-only production check found Netlify still serving Resume Studio engine v2. The local page uses v4. Render reported healthy without revision metadata. No commit, push, deployment or production data changes were made.

Next, evaluate a single Unicode-capable renderer against all six approved templates using equivalent synthetic content, then wire authenticated revisioned drafts for website and extension reuse. Continue with encrypted profiles, full-fidelity exports, and hosted sync and portal acceptance.
