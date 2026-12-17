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

## 2026-12-07 — Implementation strategy

- Recorded the extension release, resume renderer and draft sync, and document intelligence strategy in [IMPLEMENTATION_STRATEGY.md](IMPLEMENTATION_STRATEGY.md), including acceptance gates and the first verification checkpoint.

## 2026-12-07 — First execution checkpoint

- Hosted Netlify Resume Studio returned engine v2 while the review branch uses v4. Render health returned HTTP 200 without a revision. Hosted OAuth, pairing, and portal compatibility remain unverified. The hosted frontend cannot establish acceptance for the reviewed changes.
- Compiled the F01 and F02 reference preambles with the same synthetic name and summary as the vector exports. All four outputs were one page. F01 vector text started 0.92 pt lower for the name and 10.58 pt lower for the body. F02 differed by 0.29 pt and 9.15 pt respectively. The references used Latin Modern and the vector output used Times or Helvetica. Approved files were kept intact.
- Both vector exports explicitly rejected the synthetic Devanagari name. The cached Tectonic bundle lacked fontspec. A native XeTeX font probe generated a PDF using a local Windows font but failed exact extraction of the synthetic name. This probe is diagnostic only. Next, compare selectable Unicode output with a pinned redistributable font in a full TeX bundle and a Chromium print candidate. Require visual and extracted-text checks before choosing a renderer.

## 2026-12-07 — Chromium Unicode renderer probe

- Printed the existing F01 and F02 HTML for a synthetic Devanagari name in local Chromium, using a temporary embedded Noto Sans Devanagari font. Both one-page A4 outputs preserved the exact name and summary on text extraction, retained a clickable email link and displayed the name correctly in rendered page images. Two warm-session exports took 440 ms combined, including page and font loading.
- This was a temporary browser probe with an inline font override. The production renderer, bundled fonts, exact reference layout and hosting limits require separate validation. Chromium now has positive Unicode evidence. The cached XeTeX probe failed exact extraction.
- Reconfirmed the current document baseline at 10 unit cases, 2 adversarial cases and 6 template round trips. The held-out skill F1 was 98.17% for resumes and 100% for JDs on 20 fixtures each. OCR and per-field accuracy remain unmeasured.

## 2026-12-07 — Resume Studio scrolling and profile fill

- Removed the fixed outer height and overflow clipping. The editor now follows page scroll, the desktop preview stays sticky and keyboard-scrollable, and narrow layouts stack with a preview shortcut. Preview zoom uses layout dimensions. Increased field and heading sizes and added label associations.
- Replaced destructive profile refresh with explicit fill for blank fields and empty sections. Existing draft content remains editable and requires a normal save. Added legacy link and location aliases to the canonical normalizer.
- PASS — Chrome bottom-field access, no horizontal overflow and fit-to-width at 1095, 1366, 1440, 1920 and 390 px. Verified selective DOCX import, profile persistence, repeat imports, blank-section fill with existing draft values preserved, saved revisions and generated PDF. Resume suite 48/48. Axe still flags contrast, redundant alternative text, visible-label mismatch and landmarks. Production was outside this local check.

## 2026-12-07 — ATS Checker input redesign

- Replaced the mode toggle and oversized upload card with two visible text fields and one upload button for each input. Moved optional role details below the JD, put results below the inputs and added persistent high-contrast field errors with focus and screen-reader announcements. Fixed results markup that placed the highlighted comparison inside the hidden Summary tab.
- PASS — Chrome verified pasted resume and job description, missing inputs, unrelated text, invalid uploads, result and comparison views, and no horizontal overflow at 390, 1095, 1366, 1440 and 1920 px. Earlier browser pass verified PDF resume analysis and DOCX resume plus DOCX JD analysis with the redesigned inputs. Final Axe run flagged only the shared navigation landmark. Parsing evaluation passed 18 checks. Changes are local.

## Standing owner instruction

- Push verified workspace changes to GitHub after checking the diff, tests, and staged secrets. Use the established main branch workflow. Separate production operations still require the applicable owner authorization.

## 2026-12-07 — Hosted ATS PDF worker and recovery

- Reproduced Netlify CSP blocking the CDN worker and forcing PDF.js to fall back in a Chrome fixture with a PDF and Markdown-style JD. The fallback fixture still scored, so the exact cause of the reported stalled run is unconfirmed.
- Bundled the pinned PDF.js worker and license at a same-origin URL without changing CSP. Added a 20-second extraction timeout with PDF worker cleanup, visible recovery guidance and guarded analysis setup.
- PASS — Chrome under the production CSP successfully scored the synthetic PDF without the worker block and recovered from an injected stalled parser. Parsing evaluation passed all 18 checks.

## 2026-12-07 — Resume Studio template picker

- Simplified setup to career level, optional target role and three templates for the selected level. Used compact previews on wide screens and short template names with plan labels on mobile. Put selection status and the Create resume action in the picker.
- Creating from the picker now adds a new saved draft. Opening the current draft remains a separate action. Corrected the saved tab to hide the actual editor and checked returning to the picker.
- PASS — Chrome at 1039, 1366, 1440, 1920 and 390 px, career-level filtering, Pro template selection, new draft creation without overwriting the previous draft, and saved tab navigation. Resume Builder suite 48/48.

## 2026-12-07 — Role guidance and readiness

- Added 300 roles, 25 category packs, evidence-based summary alternatives and an explicit bullet editor. Added a local readiness indicator to the existing preview. Existing scoring, templates, export and extension entry points remain available.
- PASS — targeted intelligence suite, Resume/API 48/48, extension 104/104 and synthetic Chrome workflow. See [implementation report](../JOBXAPPLY_ROLE_BASED_RESUME_INTELLIGENCE_AND_ATS_READINESS_REPORT.md) for actual coverage, artifacts and open acceptance. Local changes only per the task brief.

## 2026-12-08 — Resume Studio responsiveness and readiness

- Render all six template choices before profile sync. Use lightweight thumbnails in setup and the rendered resume in the editor. Keep the selected template and career level intact during sync.
- Add a visible role dropdown control and a section picker in the editor. Start Resume Studio with the desktop sidebar collapsed and allow manual expansion.
- Show PDF progress and errors in the preview toolbar, suppress overlapping exports, and time out stalled generation. Preserve the existing server PDF endpoint and export entitlements.
- Require a documented contribution for full content points and distinguish role relevance from overall readiness.
- PASS — Resume API suite 48/48, extension verifier 104/104, intelligence regression and Chrome with delayed profile sync and delayed PDF response. Chrome also covered keyboard role selection, editor navigation, draft persistence, and four viewport sizes. Axe still reports contrast and accessible-name issues. Live signed-in profile and export remain unverified.

## 2026-12-08 — ATS Checker scoring and recommendation accuracy

- Reproduced 63% in the legacy Chrome flow with the supplied SDE JD, original PDF and Backend Developer option. Separated ATS readiness from job compatibility. Added evidence-backed skill groups, dated relevant experience, education, and safe summary alternatives and draft handoff.
- Chrome on the original PDF returned 26% compatibility and 94% readiness. It identified 4 experience and 6 project statements. An independent retail JD produced 0% compatibility without generated retail claims. Synthetic PDF, DOCX and text scored identically.
- PASS — ATS assessment, parsing 18/18, Resume API 48/48, role intelligence, extension 104/104 and Chrome across four viewport sizes. Axe reported one moderate shared-navigation landmark issue. See [remediation report](../JOBXAPPLY_ATS_INTELLIGENCE_ACCURACY_AND_SCORING_REMEDIATION_REPORT.md). Local only under this brief's approval constraint.

## 2026-12-08 — Adaptive Resume Readiness V2

- Reproduced the historical 100/100 sparse draft with a synthetic fixture. Replaced binary readiness with versioned scoring for selected content, practical evidence, role alignment, career stage, contact integrity and actual PDF checks.
- Added contextual optional questions, reviewable summary and improvement actions, adaptive section order for new drafts, and revision-specific PDF validation. Deliberately cleared draft fields remain blank.
- PASS — 144 fixtures, 12/12 paired rankings, Resume API 48/48, role intelligence, ATS assessment, extension 104/104 and delayed-export Chrome with revision checks. Inspected 12 sample resumes across all six templates. See [V2 report](../JOBXAPPLY_ADAPTIVE_RESUME_INTELLIGENCE_AND_SCORING_V2_REPORT.md). No commit, push or deployment.

## 2026-12-08 — Adaptive Resume Layout V3

- Share measured PDF text wrapping, spacing and flow across adaptive layout selection and export. Keep automatic body text at 10 pt or larger. Preserve explicit settings, education metadata, project dates and clickable destinations.
- Same-input before and after PDF measurements were 70.0% and 84.8% vertical text span. Revised source reconstruction retains two projects, all ten bullets and five original link targets.
- PASS — 48 synthetic template/scenario combinations on 56 PDF pages, Chrome layout and export, Resume API 48/48, readiness, ATS and extension 104/104. See [V3 report](../JOBXAPPLY_ADAPTIVE_RESUME_LAYOUT_V3_REPORT.md). Local only.

## 2026-12-08 — Career Profile intelligence and interactive resume improvements

- Added structured career records, legacy note retention, overlap-safe dated experience, version-bound profile writes, cloud conflict recovery, persona-aware extension cache handling and targeted neutral employer routing.
- Added editable summary review, safe batch formatting and undo, targeted evidence navigation, PDF fragment review and ATS diagnostic actions. Profile records can be included individually in the selected draft.
- PASS — Chrome synthetic Career Profile conflict and save flow, Resume Studio replacement and undo, ATS format parity, Profile API and Resume Builder 50/50, backend 54/54, legal 31/31, extension 104/104. PostgreSQL and installed-extension sync remain unverified. See [V3 report](../JOBXAPPLY_CAREER_PROFILE_INTELLIGENCE_AND_SMART_RESUME_IMPROVEMENTS_V3_REPORT.md). Local changes only.

## 2026-12-08 — Extension popup sizing

- Reproduced toolbar popup widths of 142 px disconnected and 157 px connected in Edge. The prior viewport-relative cap let the content-sized popup collapse to its intrinsic minimum.
- Fixed popup width at 380 px with a content-driven height and a 580 px scrolling cap. Account labels truncate in the compact row and the email expands on keyboard focus. The side panel retains independent responsive sizing.
- PASS — Edge toolbar popup measured 380×387 disconnected, 380×528 with pairing expanded, 380×463 connected, and 380×580 with sync controls or longer fixture states. No horizontal overflow. Side panel verified at widths of 295, 430 and 580 px. Extension verifier 104/104. Built a separate local test ZIP.

## 2026-12-08 - Extension application preparation

- Corrected Greenhouse name collisions and nested label parsing. Added scoped dropdown selection, structured education routing, progressive typing, explicit document handling and field-level feedback.
- Connected existing extension surfaces to a tab-bound workflow and added editable cover-letter PDF and text actions. Preserved existing authorization and manual submission paths.
- Extension regression verifier passed 104/104. Edge 158 passed the controlled Greenhouse-origin fixture in 1,875 ms. Live portal behavior, full synchronized workflow and entitlement behavior remain unverified. See the [workflow report](../JOBXAPPLY_INTELLIGENT_AUTOFILL_AND_UNIFIED_APPLICATION_WORKFLOW_REPORT.md).

## 2026-12-08 - Career Profile resume coverage and reusable answers

- Coverage now recognizes the master resume metadata already saved in Career Profile and links the incomplete check to its upload control. The profile refreshes coverage when the document is added or removed.
- Added optional job source, interview availability, work schedule and travel answers to the existing persona-specific answer vault and server normalizer. Employer-specific answers remain for manual review.
- Four focused coverage assertions and the Career Profile intelligence suite passed.

## 2026-12-08 - Loading states and Render incident

- Autofill Lab renders bundled maps immediately, refreshes remote maps independently, and shows profile loading feedback before computing coverage.
- Admin access verification uses a visible skeleton and an error/retry state. Overview requests run concurrently and reuse the initial verification response for statistics. The user detail dialog clears stale controls, aborts outdated requests and exposes a retry on failure.
- Edge fixtures verified the access skeleton, statistics rendering while health was pending, one stats request on cold entry, profile fetch failure and successful retry, and Lab selection before profile sync. The public backend health endpoint returned HTTP 200 in 0.37 seconds. The private Render crash logs were unavailable, so the exit cause remains unverified.

## 2026-12-08 - Portal catalog and form coverage

- Added hosted portal detection for Workable, Recruitee, Teamtailor, Personio, Breezy HR, Jobvite, Oracle Recruiting and SAP SuccessFactors. Fixed shared Ashby recognition and aligned iCIMS, SmartRecruiters, BambooHR, Rippling and Taleo with the catalog. Lab labels form-based support separately from mapped support.
- Autofill now scopes writes to a single qualifying candidate form and recognizes standard contact autocomplete attributes. It avoids unrelated newsletter, sign-in and search forms, and skips multiple plausible candidate forms.
- Edge fixtures verified Greenhouse, a Workable-shaped application, a custom career site, portal URL recognition, and the homepage and Lab catalog. The existing verifier passed 104 checks. Rebuilt the three allowlisted extension ZIPs at version 0.1.1. Hosted employer forms and marketplace releases were outside the test.

## 2026-12-08 - Professional résumé templates V4

- Added J01–J10 to the shared renderer and existing selection screens. Preserved the six legacy IDs and existing export gates. Generated production PDF thumbnails and local comparison artifacts from the supplied references.
- Resume Builder 60/60, layout 128 fixtures and extension 104/104 passed. Edge verified gallery selection and switching. Full Unicode PDF embedding, compiled LaTeX parity and a hosted extension end-to-end pass remain open.

## 2026-12-08 - Greenhouse application preparation follow-up

- Added a bounded read-only Greenhouse posting lookup when application pages omit the description. Added visible manual job title, company and description entry, one-click targeted resume preview and an expanded unresolved-field list.
- Added Location (City), safe autocomplete option handling and education month/year routing from an unambiguous record. Employer-specific screening and optional demographic answers remain manual.
- Edge 158 filled eight expected fields in a controlled Greenhouse-shaped form and reported a missing graduation month without inventing one. The posting fallback and failure paths passed a mocked test, and all 104 extension regression checks passed. Hosted account permissions and the exact employer form remain unverified.

## 2026-12-09 - Edge install-time script dependency

- Confirmed the reported TypeError in Edge on the extension setup page. Install-time injection ran content.js alone, omitting the portal catalog. It now uses the manifest's ordered scripts, and the content script falls back safely. Verified the setup-page check and manifest order. Extension regression suite passed 104/104. Rebuilt v0.1.4.

## 2026-12-09 - Ordered autofill and final portal verification

- Autofill follows page order, skips unknown inputs and checks written values before showing completion. The report flags values changed by the portal and shows the verified fill count. Edge 158 reproduced a city being cleared by a later field change and verified the resulting review status.
- Moved Tracker sync to worker scope and outside the fill outcome. Added a default master PDF fallback when several recognizable job skills have no profile match, and addressed common generated cover-letter separators.
- Next stages are hosted template negotiation, review and combined attachment of approved documents, and consent-based correction capture. Map confirmed reusable facts to the selected persona, scope employer-specific answers to that employer, exclude sensitive screening, and verify that declining leaves storage untouched.
- Extension regressions passed 104/104. Rebuilt v0.1.5. Live employer behavior and the new default-resume path remain unverified end to end.

## 2026-12-09 - Portal form compatibility and reviewed answers

- Location fields and combo queries receive a single complete input event. Notice period uses the saved profile and converts explicit day values for numeric controls. Add-button expansion is limited to one unambiguous record and a clearly labeled button linked to its section.
- Added a direct existing-resume route, a combined attachment action for a selected PDF and reviewed cover letter, and optional photo storage through Career Profile. Photo binary stays in the browser document vault.
- City and notice-period corrections can be reviewed and saved per answer to the active extension persona. Changes to account or persona invalidate captured suggestions.
- Edge verified the updated controlled fixture with nine retained values including numeric notice period. All 104 extension regressions passed. Live portal Add widgets, the combined attachment UI and the consent dialog remain to be verified end to end.

## 2026-12-09 - Default resume and compensation

- Career Profile can open a separate persona-specific default resume draft. After review the owner can save the PDF to the connected extension on this device. Apply can preview and Resumes can attach that approved file without a description.
- Annual salary expectation labels map to expected compensation. Verified in a controlled Edge form that 450,000 is entered as 450000, a bare 4 is left for review, and explicit 4 LPA becomes 400000 in an INR input.
- Verified the website default draft and explicit PDF handoff in Edge with mocked transport. The hosted website-to-extension flow and employer attachment remain unverified. Extension regressions passed 104/104. Rebuilt v0.1.7.

## 2026-12-09 - Live review refresh and movable autofill bar

- Reviewing corrections rechecks the current controls and removes answered items from the unresolved list independently of the reusable answer consent step. Radio choices use the group label where available.
- The floating bar has a dedicated pointer drag handle with keyboard arrows as an alternative. Verified in the Edge fixture that reviewing a manually selected month clears it from unresolved results without a learning suggestion, and that the handle moves the bar. All 104 extension regression checks passed. Rebuilt v0.1.8.

## 2026-12-09 - Single Career Profile and simplified extension

- Hid profile switching and management from the normal website and extension UI while retaining saved records and sync. The popup presents one primary preparation action and groups secondary actions under More options.
- Consolidated resume and cover letter preparation into Apply with one document approval action. Kept Tracker, Profile and Settings accessible and added a status for locally tracked jobs.
- The controlled Edge fixture checked that the existing PDF picker opens in Apply, the separate Resumes tab is absent, and attach remains disabled before selecting a document. Rebuilt v0.1.9.

## 2026-12-09 - Career Profile section navigation and document vault

- Grouped existing fields under Personal details, Education & projects, Employment & skills, Credentials & links, Documents, Resumes, Job preferences, Saved answers and Sync & security. Preserved field and upload keys, structured record collection and legacy deep links.
- Centralized application photos, academic files and ID documents. Added a browser-local photo preview, a separate diploma slot and custom target roles.
- Edge fixtures verified section navigation, legacy master-resume deep link, local photo preview/removal and no horizontal page overflow at 390 px. Career Profile intelligence regression passed.

## 2026-12-09 - Workable inputs, saved-answer approval and role-based resumes

- Send complete addresses in one event, map the Workable Address prompt to saved city/region/country, and support known education month/year values in scoped date inputs. Allow PDF target discovery through an explicit labeled upload group. Keep demographic answers manual and make gender optional in Personal details.
- Review corrected answers exposes Approve and save and Skip controls for recognized reusable corrections. Career Profile can import approved entries for the same connected account and active profile.
- Added an explicit role preset PDF action on the application workspace using the existing manual export endpoint and confirmed Career Profile data. No job description or generated qualifications are needed.
- Edge fixture passed for Workable-style address and education month fields. No-JD role client check, 104 extension checks and Career Profile intelligence passed. Hosted document upload, answer transfer and role-based generation still need real-account verification. Rebuilt v0.2.0.

## 2026-12-10 - Admin access, inspection and publishing repairs

- Added a lightweight admin session check and account-scoped in-memory caching. The inspector now calls the redacted account endpoint and handles lookup failures.
- Fixed the dashboard announcement response mapping. Added validated image and link fields, an editor preview, durable CMS maintenance settings and a read-only check of published SEO metadata.
- The isolated `node backend/test-suite.js` run passed all 59 checks. A controlled Edge fixture passed for admin bootstrap, banner preview, CMS loading and published metadata inspection. Hosted timings and live admin publishing remain unverified.
- Permanent deletion, automated suspension and the broader analytics redesign remain in the admin rebuild plan.

## 2026-12-10 - Extension workflow implementation plan

- Traced the popup, sidebar, form selection and saved-answer import paths. Recorded implementation phases and browser acceptance checks in design-plans/extension-one-click-application.md.

## 2026-12-10 - Extension application preparation improvements

- Added a labeled popup connection indicator, full-question mappings for residence and notice period, and more readable application review rows with a Go to field action.
- Moved resume and cover letter attachment actions into Apply with an optional in-panel preview and editable cover letter. Attachment states report that the file was selected and direct the user to portal upload status.
- The extension verifier passed 104 checks. The Edge fixture passed with 12 retained writes and verified the cover letter preview dialog and popup status rendering. Rebuilt v0.2.1.
- Direct saved-answer cloud sync, individual field retry, expanded Tracker controls and live portal verification remain open.

## 2026-12-10 - Extension Check match implementation plan

- Confirmed the Apply match score comes from the skill-only helper. Traced the website assessment and canonical profile fields and documented the shared evidence, scoring and acceptance plan in design-plans/extension-evidence-based-match.md.

## 2026-12-10 - Evidence-based extension Check match

- Replaced the skills-only panel with local shared qualification evaluation and a Career Profile adapter. Added weighted evidence coverage, required conflict notices and expanded requirement evidence.
- Ran the shared ATS assessment suite, 104 extension verifier checks, focused match fixtures and the Edge sidebar fixture. Edge verified a nontechnical JD, 50% match, 100% evidence coverage and a required notice-period conflict using mocked usage authorization.
- Rebuilt local v0.2.2 packages. Country-specific authorization requires a scoped record. Unsupported or ambiguous conditions stay unconfirmed. Hosted entitlement and portal behavior remain unverified.

## 2026-12-10 - Autofill review, Workable sections and default resume

- Fixed contextual city dropdown matching and deduplicated Workable location components. Enabled the scoped Add button for a single confirmed education or employment record, and recognized Workable-style month fields inside a matching education card.
- Suppressed optional unrelated upload review rows, prioritized required fields, grouped the popup status with the plan badge, and consolidated duplicate document attach controls.
- When no default PDF is available, the default resume action requests the standard PDF from the existing manual resume generation route. Local client regression and controlled Edge checks passed, along with 104 extension verifier checks. No live portal attachment or hosted default PDF request was verified.
- Rebuilt local extension v0.2.3, including the pending evidence-based Check match update.

## 2026-12-10 - Guided extension application interface

- Simplified the popup around the current page and one prepare action. Grouped account and sync actions under Profile and settings.
- Reordered Apply into autofill, review, documents and manual finish. Moved match and description into a disclosure, kept document options contextual, and added inline progress and clearer conditional instructions.
- Added reduced-motion-aware review scrolling and brief appearance transitions. Edge verified review focus, finish visibility, match disclosure, modal preview, popup and no horizontal sidebar overflow at 320, 380 and 560 pixels. The 104 extension checks passed.
- Rebuilt the local v0.2.4 extension package. Live portal behavior and remote release remain unverified.

## 2026-12-10 - Platform readiness inventory

- Compared the feature registry, release plan, known issues, recent extension and admin changes, and active frontend surfaces. Recorded remaining implementation and hosted acceptance checks in the owner-facing checklist. No production write or destructive test was run.

## 2026-12-10 - Extension release sign-off and local platform checks

- Loaded the extracted v0.2.4 Edge release archive. The controlled browser flow exercised the floating Fill button through the real extension service worker with mocked authorization and tracker transport. It retained 12 fields, recorded the job as preparing and did not submit the form. Checked document targeting, cover preview, Check Match and guided review in the same suite.
- Passed 104 extension checks, 59 backend checks, 41 mock payment checks, 31 legal checks, focused match and default resume tests, shared ATS regressions and 11 checks against a temporary local PostgreSQL 16 database.
- Netlify extension setup and Render health returned HTTP 200 before release. Hosted Google sign-in, actual employer upload and current deployment revisions require separate verification.

- The hosted Netlify ZIP matched the tested archive. The hosted plan catalog exposed a manual-versus-tailored copy mismatch; corrected the catalog copy and reran 41 mock payment and 59 backend checks.

## 2026-12-10 - Website workspace verification and ATS input feedback

- Edge loaded Career Profile, Resume Studio, Cover Letter Studio, Tracker and ATS Checker with fixture authentication. ATS rejected an unrelated article, scored a valid job description and explained why an image-only PDF could not be read. The browser fixture uses the existing integrity-pinned CDN dependencies.
- Removed the fixed 600 ms ATS delay, cleared stale results after invalid inputs and separated actionable document failures from analysis errors.
- Passed 60 Resume Builder checks, 128 layout fixtures, Career Profile intelligence, resume intelligence, ATS assessment and 59 backend checks. Backend coverage includes Tracker updates and one cover letter template generation. Full signed-in production flows, all cover letter templates and OCR remain open.

## 2026-12-10 - Website release follow-through

- Verified all ten cover-letter templates with a synthetic account. Fixed the draft fixture to check its actual text, rejected unknown template IDs, and escaped text in preview markup even if the sanitizer is unavailable.
- Inspected first-page renders for all sixteen local resume PDF templates. The 60 resume checks passed. Characters outside the built-in font encoding still produce an explicit PDF export error. Full Unicode rendering, OCR, authenticated hosted flows and cross-device sync remain open.
- Edge workspace and ATS regression passed. Backend suite passed 71 checks.

## 2026-12-10 - Admin access and recovery verification

- Active admin pages now use the server session endpoint before revealing the workspace. The shell no longer treats browser-cached roles or a shared JWT prefix as proof of access, and the legacy parallel stats authorization is skipped on the updated pages.
- Added a deadline to admin reads and a retry state for service errors. Edge verified 503 recovery, removal of the loading gate after successful verification, and 403 redirection despite a cached admin role.
- This is a local admin change. Hosted latency, retention-approved deletion, moderation, broader publishing and analytics remain open.

## 2026-12-10 - Admin loading, accounts, publishing and analytics

- Verified server-gated startup, outage retry and denied access in Edge. User search and pagination now use the existing backend filters and cohort totals, and protected or malformed session revocation requests are rejected.
- Verified isolated suspension and reinstatement, CMS maintenance updates and discovery publishing to both public plain-text routes. Netlify rewrites connect the public discovery paths to stored settings. The editor verifies both public responses before reporting publication.
- Acquisition analytics now discards stale requests and preserves the last successful figures when refresh fails. Browser fixtures covered the refresh failure, user drawer and pagination, and CMS and discovery actions. Backend suite passed 76 checks.
- Hosted authenticated workflows and performance, automated moderation, permanent erasure, general CMS page publishing, and public HTML metadata publishing remain open.

## 2026-12-10 - Admin rollout recovery

- Netlify had the current admin editor while Render still served f7862ac. Triggered a Render deploy of GitHub main. Both Render discovery routes and corresponding Netlify files subsequently returned HTTP 200 with matching content. Public CMS responded successfully with maintenance off.
- Replaced forced discovery rewrites with a bounded Netlify edge request that falls back to the existing bundled files. Local tests covered valid published text, HEAD, unauthorized responses, incorrect media types and backend errors.

- Signed-in production Edge verified the unchanged discovery text through the publish form and both public URLs. Saved the existing CMS settings with maintenance off and confirmed the resulting public state. Verified homepage metadata, public robots and sitemap responses, Users & Access pagination, and Growth & Funnel loading. No account moderation was performed in production.
- Follow-up scope includes stale discovery copy, HTML SEO metadata authoring, general CMS drafts and rollback, authenticated latency measurements, and policy approval for account erasure and automated moderation.

## 2026-12-10 - Page drafts, SEO metadata and discovery copy

- Added authenticated draft, publish and rollback controls for Homepage, Features and Pricing. Page copy and SEO fields are plain text, public reads expose published values only, and rollback preserves the draft. The Netlify Edge handler renders page copy and metadata in the served HTML while preserving security headers.
- Updated the bundled discovery files to describe the current workflow and limits. Verified 79 isolated backend checks, both edge fallback suites and the controlled Edge editor flow.

### 2026-12-11 — Production checkout preflight and CMS rollout
- Netlify rejected unsupported on_error declarations. Corrected deployment and verified hosted admin draft form and discovery files. Features has no published override. Live revision rollback remains unverified.
- Render health and pricing returned 200. Public status reported PostgreSQL available and Razorpay test credentials with a webhook configured. Both provider dashboards require sign-in.
- Blocked public sandbox checkout in production and live orders outside production or without payment secrets. Local node backend/payment-test-suite.js passed 43/43 with mock payments. No real orders or public checkout activation.

### 2026-12-11 — Payment readiness recheck
Render deployed 9102c2d on Free. Stored ID and running API still indicate test mode, public checkout disabled. Razorpay live webhook enabled with six events. Invalid signature rejected (400), signed live delivery unverified. Public home, pricing, CMS shell and plans returned 200, anonymous admin health 401. No order or purchase. Fixed stale ATS and LaTeX security fixtures and asserted JSON response type and both escaped commands. Local payment 43/43, compliance 31/31, adversarial 22 passed and 1 N/A. Backend npm audit --omit=dev found zero vulnerabilities.

### 2026-12-11 — Live gateway configuration verified
Render 9eeba07 live, API healthy with PostgreSQL and live mode. Saved public key ID matches the active Razorpay key. Public checkout disabled. Six live events enabled on the correct URL, unsigned/invalid signature rejected (400). No successful signed event observed in recent logs. API secret authentication and end-to-end fulfillment remain unverified. No real order, payment or paid plan. Home, pricing, discovery files, CMS shell and plans 200, anonymous admin health 401. Official extension ID allowlisting still needs confirmation.
Fixed overlapping local fixture ports after concurrent suite failures. Concurrent rerun passed backend 79 and compliance 31. Payments 43, security 22 (1 N/A), direct extension verifier 104 passed.

### 2026-12-11 — Launch controls and checkout
- Pinned the direct-download Chromium ID knilojmcoopohbcnkclbikgfcnbblhnl with a public RSA SPKI only. Edge loaded version 0.2.5 from the rebuilt archive with that ID. Store-issued IDs must be verified separately before adding them.
- Shared account eligibility checks with order creation. Pricing, onboarding and Settings now require explicit prepaid consent in one accessible dialog. Added a read-only live gateway probe at startup, discarding response data and logging HTTP status only.
- Local payment 43, compliance 33, security 22 applicable, extension 104 and backend 79 passed. Edge fixture and scoped axe checks passed at 1366, 1440, 1920 and 390 widths including reduced motion. Mock cancellation and verification exercised without a real order. Live signed event and fulfillment require genuine provider evidence.

### 2026-12-11 — Controlled checkout and concurrent access
- Configured a single verified email in Render only, with public checkout off. No purchase. Added a startup gate self-check without logging account identifiers. Removed reliance on editable verification metadata and guarded stale admin roles and revocation checks.
- Reproduced shared-IP exhaustion after 120 first-profile calls. Split verified account and health budgets, bounded workspace concurrency and queueing, limited payment verification, and skipped unused rendering. Local tests use synthetic signed claims, never real Google signup.
- node backend/burst-test-suite.js 200 --pg used a temporary loopback PostgreSQL cluster. All 1,000 requests returned 200 across five concurrent waves. p95 ms 1135 first profile, 495 consent, 549 preview, 893 PDF, 313 subsequent read. Admin denial, throttles and isolation passed. No hosted load test. This does not establish capacity on the free host or measure Supabase OAuth.
- Backend 79, payments 43, compliance 33 and applicable adversarial checks 22 passed. Checkout browser fixtures passed. Signed live fulfillment remains owner-only verification.

## 2026-12-14 - Consolidated security remediation and stabilization
- Remediated confirmed findings from both Dec 14, 2026 audits without changing product scope, pricing, quotas, templates, or Google-only auth:
  - **FUNC-01:** Fixed `POST /api/resume/normalize` undeclared `isPreviewOnly`/`fmt` references (`backend/sync-server.js`), enforced object validation and `120/hr` rate limit + workspace concurrency guard.
  - **DB-01 & INFRA-01:** Replaced permanent PG disablement on `pool.on("error")` (`backend/db.js`) with single-flight `probePgHealth` + backoff+jitter recovery, preserving fail-closed production errors and atomic payment transactions; added PG `revoked_tokens` table + RLS (`01_enable_rls.sql`) and bounded `sseTickets`.
  - **AUTH-01, SEC-01, AUTH-02, SEC-02, SEC-03:** Enforced JWT `iss`/`aud`/`role !== "anon"` and impersonation claims (`sync-server.js`, `auth-handler.js`), fixed malformed Cookie `POST /api/auth/logout` hang, externalized OAuth callback (`auth-callback.js`) & admin login (`admin-login.js`) removing `jobxapply:shareAuth` CustomEvent and `?access_token=` query fallback, wired `logout()` keepalive revocation (`shared-shell.js`), and tightened CSP in `netlify.toml`.
  - **EXT-01 & EXT-02:** Replaced `tmp.innerHTML` JSON-LD parsing in `extension/content.js` with tag-stripped inert `DOMParser`, locked `jobxapply:openUpgrade` in `extension/background.js` to `https://jobxapply.netlify.app`, and rebuilt all 3 extension ZIPs (SHA-256 `d4e3143779b767be6976bece039ebab168a7d449a833c522696455c4b92350d9`).
  - **TEST-01, TEST-02 & ARCH-01:** Removed dead `/api/config` route from `publicEndpoints`; repaired `resume-builder-test-suite.js` (62/62), `sec-verification.js` (17/17), `seo-verification.js` (32/32), and isolated `prepub-e2e-suite.js` (203/203).
- Executed full post-edit verification: extension (104/104), backend core (79/79), payment (43/43), monetization (49/49), adversarial security (22/22, 1 N/A), legal compliance (33/33), layout (128/128), intelligence/assessment/profile/parsing eval suites, feedback (11/11), acquisition (24/24), Edge MJS & Playwright E2E suites, secret-scan (0 secrets), npm audit (0 vulnerabilities), and disposable PG16 suites (`pg-integration` 11/11, `pg-legal` 11/11, `pg-acquisition` 12/12, `burst` 120 --pg 600/600, plus DB outage fail-closed & restart recovery check).
- Public paid checkout remains `NO-GO` pending owner action on `LEGAL-01` (5 unset `LEGAL_*` Render env vars), hosted deploy/OAuth verification, Supabase Cloud RLS verification query, Edge Store upload, and controlled live ₹199 purchase/refund proof.

## 2026-12-14 - Final residual security hardening & deployment preparation
- **CSP Hardening (`F20` / `SEC-03`):** Externalized all inline `<script>` blocks across 48 frontend HTML files (preserving JSON-LD `<script type="application/ld+json">` metadata) and replaced all static/dynamic inline `on*=` attributes in HTML files plus `shared-shell.js` and `admin-shell.js` with registered DOM / delegated `data-*` listeners. Removed `'unsafe-inline'` from `script-src` globally in `netlify.toml`. Verified 88 frontend JS files syntax cleanly (`node -c`), `sec-verification.js` (19/19), and `tests/csp-browser-verification.cjs` (28 routes + interactive tabs in Edge 159 under global CSP: 0 violations, 0 pageerrors).
- **JWT Compatibility, Durable Revocation & Critical Rate Limits (`AUTH-01` / `INFRA-01`):** Added `ES256`/`RS256` JWKS verification (`crypto.createPublicKey` + 15m TTL cache + 60s rotation refetch) alongside `HS256` in `backend/sync-server.js` with `alg: none`/key-confusion/`role: anon` blocking. Moved `POST /api/auth/logout` ahead of the generic DB outage gate so it clears browser `Set-Cookie`, persists `revoked_tokens`, and returns honest HTTP `503 REVOCATION_PERSISTENCE_FAILED` (`browserSessionCleared: true, tokenRevoked: false`) on PG failure. Added `security_rate_limits` PG table + atomic single-upsert `checkDurableRateLimit()` for auth, passcode sync, admin mutations, account deletion, and payment create/verify/reconcile routes. Updated `backend/migrations/01_enable_rls.sql` to create `revoked_tokens` and `security_rate_limits` idempotently before enabling RLS across all 26 tables and revoking `PUBLIC`/`anon`/`authenticated` table & sequence privileges.
- **Extension Hardening, Git Hygiene & Tests:** Replaced `DOMParser` JSON-LD extraction in `extension/content.js` with pure text-only `stripHtmlToText` (verified in Edge with an observable HTTP trap server: 0 scripts fired, 0 network requests). Rebuilt all 3 extension ZIP packages (`SHA-256: 81a75bbdba9145d9771cd720f1709c353b7b71ded80088e0a27f2cd5dc3420b3`). Reverted unintended `database/telemetry.json` counter bump (`746 -> 734`), added maintained regression suites (`tests/residual-security-regressions.js`, `tests/csp-browser-verification.cjs`, `tests/pg-resilience-migration-test.js`), verified `secret-scan.js` (0 unexpected secrets), `npm audit --omit=dev` (0 CVEs), and wrote [`docs/JOBXAPPLY_FINAL_RESIDUAL_SECURITY_AND_DEPLOYMENT_REPORT.md`](../JOBXAPPLY_FINAL_RESIDUAL_SECURITY_AND_DEPLOYMENT_REPORT.md).

### 2026-12-14 — Targeted ATS matching
- Local representative Java fixture moved from 100% with two recognized skill rows to 95% with seven assessed rows. The same résumé against the fashion fixture moved from 100% to 0% because four missing skills became visible and the unrelated discipline received no credit. The original production résumé and listings were unavailable for exact replay.
- Separated credential level from academic discipline, scored explicit skill phrases outside the taxonomy, preserved alternatives and eligibility, and required evidence for proficiency. Summary variants now lead with work, education, projects, or skills independently.
- Targeted cross-industry fixtures, existing ATS and extension match regressions, profile intelligence, backend 79/79, extension 104/104, and the Edge ATS smoke passed. No release or archive rebuild. Shared web and extension parser sources match.

### 2026-12-14 — Cover letter evidence and preview
- Shared deterministic letter generation between website and extension while retaining the existing extension JD and entitlement entry point. Replaced résumé summary copying with ranked saved evidence. Added recipient and URL validation.
- Fixed fitted paper bounds and print scale, restored ATS evidence button styling, and corrected checkbox sizing and employment removal styling. Targeted content and four-width Edge checks passed. Backend 79/79 and extension 104/104 passed. No deployment or download rebuild.

### 2026-12-15 - Marketing copy and public funnel checks
- Updated homepage, extension landing metadata and body copy, and pricing copy to describe supported desktop autofill, manual review and submission, ZIP setup, and checkout availability after sign-in. Existing links, features, and page layouts were preserved.
- PASS: `npm.cmd run test:extension` (104/104); `node tests/csp-browser-verification.cjs` (28 routes, zero script policy violations or page errors). Focused Edge checks passed for headings, link targets, and the signed-out ZIP redirect at 360, 390, 768, and 1440 px. All 27 sitemap entries resolve to local source paths.
- FAIL: Pricing scrolls horizontally at 360 and 390 px. The 360 px baseline and edited page both measured 398 px document width. Layout changes require owner approval. Production indexing, marketplace availability, real-user activation, and live checkout were not verified.

### 2026-12-15 - Mobile campaign destination checks
- PASS: Signed-out ATS Checker rendered the match summary for a representative Java role at 360 and 390 px in Edge mobile emulation with no horizontal overflow. A short initial job description did not produce results.
- PARTIAL: Photo/signature resizer downloaded a 320 x 240 JPEG at 1,208 bytes with a 30 KB limit at both widths. The mobile layout expanded to 398 px. Resume Studio redirected signed-out visitors to auth.
- Recommend the ATS Checker for the first mobile campaign. No product files edited during this pass.


### 2026-12-15 — Cover letter export, draft sync and resume editing
- Print into an isolated letter-only surface. Verified one-page PDF for a short fixture and no Studio toolbar or heading.
- Save cover letter drafts through the existing authenticated, revisioned profile route. Update the matching target, reopen drafts with their editor settings, and distinguish acknowledged cloud saves from local or conflicted drafts. Legacy browser drafts stay on-device until edited and are shown only when their email matches the signed-in account.
- Keep Edit résumé and Export PDF visible, simplify section navigation, and move infrequent profile actions into More. A disconnected live event stream no longer claims the browser is offline.
- PASS local backend 80/80 including save/read round-trip; Edge at four widths, fresh-browser draft reopening against a stateful API fixture, deduplication, conflict status, and résumé navigation. Production cloud persistence requires the new backend revision.

### 2026-12-15 - Marketing audit rerun
- Live browser confirmed homepage and extension still show the old universal autofill claims. Local Features and navigation also retain unsupported blanket claims. Hosted extension offers a setup guide and ZIP. Hosted signed-out ATS check completed with a fictional Java resume and job description.
- PASS: extension logic 104/104; Edge security checks across 28 routes; public-page publishing fixture; mocked checkout gates and flows; 27 sitemap paths resolve locally. The Edge Greenhouse fixture verified 12 field writes, preserved an existing answer, and reported fields that needed review or supporting documents.
- Live pairing, tracker handoff, public marketplace listing, Search Console status, and live payment remain unverified. Product files were untouched during this rerun.

### 2026-12-16 - Social sharing previews
- Production returned the legacy banner on the homepage, extension landing and pricing pages, and the legacy square logo on Features. The homepage Open Graph title differed from the X card title. The live home CMS endpoint returned no overrides during the audit.
- Updated Open Graph and X metadata on 30 pages with existing sharing cards. The versioned 1200 x 630 JPEG uses the current homepage logo. Existing canonical tags and crawler configuration were preserved.
- PASS for production homepage and legacy image HTTP 200 responses with all six crawler user agents. PASS for local metadata, canonical alignment, robots permissions, JPEG format and dimensions, and the public-page publishing regression.
- Live rendering of the replacement across sharing platforms awaits deployment approval. No push or deployment was performed.

### 2026-12-16 - Search distribution
25 canonical public routes passed local signed-out navigation. Six workspace routes redirected to auth. SEO verifier, IndexNow dry run, mobile ATS analysis, UTM capture, desktop ZIP handoff, publishing fixture and 104 extension checks passed. See SEARCH_DISTRIBUTION.md. Hosted HTTP chains and post-release engine verification remain pending.

### 2026-12-16 - Edge release audit
- Tested exact checked-in ZIP in a fresh Edge 159 profile. Greenhouse fixture verified 12 field writes. Source verifier passed 104/104 and targeted match/default resume passed 2/2.
- Three local distribution ZIPs matched. Found packaged mock profile writer and cover-letter source drift. Recorded NO-GO and pending verification in the Edge release report. Application code was untouched.

### 2026-12-16 - Branding consistency and live search baseline
- Bing confirmed imported successful sitemap (24 discovered, zero errors/warnings); homepage, ATS Checker and extension page discovered but not crawled. Live homepage eligible with title/description length diagnostics. Brave accepted owner submission, exact query blocked by challenge; Google exact branded results contain older titles, DuckDuckGo visible results did not contain JobXApply.
- Replaced legacy icon aliases and social banner using existing logo kit, standardized favicon links on all 25 canonical pages, corrected sitemap image and logo schema, aligned five public landing page metadata sets and updated bundled discovery links. No canonical mappings, feature logic, checkout, deployment or unrelated changes altered.
- PASS SEO 32/32, publishing/discovery fixtures, IndexNow dry run (25), new search distribution regression and local Edge mobile/desktop checks. Existing mobile resizer overflow remains; production direct HTTP unavailable in this runner. See SEARCH_DISTRIBUTION.md for evidence and exact post-release actions. No commit, push, deployment or new engine submission.

### Extension release remediation
- Built 0.2.6 from current source, removed the packaged mock writer and name-based profile purge, and verified three identical ZIPs. Fresh Edge passed the controlled 12-write autofill fixture.
- Production release remains NO-GO. Source inspection confirmed browser-side pairing and reusable passcode fallback still require remediation.

### 2026-12-16 - Footer contact icons and social metadata
- Added shared, accessible Email and LinkedIn SVG buttons beneath the JobXApply footer description across all 26 public footer pages. Email uses `mailto:missionhousehq@gmail.com`; LinkedIn opens the requested company URL in a new tab with `noopener noreferrer`.
- Updated existing OG/Twitter metadata and sitemap social image references to the versioned 1200×630 asset `jobxapply-social-v20261216.jpg`; preserved canonical URLs and page layouts.
- PASS: local browser checks across all 26 footer pages and 1366×768, 1440×900, 1920×1080, and 390×844 viewports. No horizontal overflow; both targets and accessibility labels verified. Production audit confirmed the old title/description and `og-banner.png?v=7` remain deployed until the next Netlify deployment.

### Organic acquisition follow-up
- Removed 2,438 verified junctions for 46 other assistants. The 53 installed marketing skill sources under .agents/skills and their generic workspace links were retained.
- Fixed the search-distribution test to read the intended image path from the sitemap generator. Local SEO/AEO/GEO checks passed 32/32, with 25 canonical routes passing the distribution test. Publishing and discovery fixtures passed. IndexNow dry run validated 25 URLs.
- Production branding remains pending. The pushed commit also includes extension and backend work outside the authorized production scope. No indexing submission was sent during this pass.

### Marketing skill fixture audit
- Added a sequential local auditor for the 53 installed marketing skills. Validated 502 fixture cases and 2,957 assertion descriptions. The AI SEO and lead-magnets packages have four rubric-only cases. Behavioral evaluation remains pending.
- Re-ran SEO verification, search distribution, public-page publishing, discovery rollout and IndexNow dry run. See MARKETING_SKILLS_AUDIT.md for commands and per-skill results.

### 2026-12-16 - Google pairing candidate 0.2.7
- Added server-generated 96-bit pairing codes, a two-minute expiry, replacement on reissue, synchronous one-time consumption, rate limiting and Google session revalidation. Codes live in memory on the issuing instance and expire on restart. This implementation requires a single backend instance or a shared atomic store before horizontal scaling.
- Removed the reusable passcode bearer paths on the backend and extension. Preserved existing vault encryption and kept local profiles during same-account sign-in. Pairing does not trigger an unsolicited profile overwrite.
- Pairing store tests passed, including expiration, regeneration, restart and concurrent consumption. Release archives match source. SHA-256 b2a46378ac0a3f28857eae75f83086aa99bee3a5ade3ccca42da0dc858ff86d1.
- Production OAuth, hosted route integration, and official Edge origin allowlisting remain unverified. Ship backend, website and ZIP together after approval. Keep release NO-GO pending those tests and an existing encrypted-profile round trip.

### Extension 0.2.8 acceptance checks
- Added PostgreSQL single-use pairing storage and migration, encrypted transient Google access tokens, durable rate-limit gating and exact extension-ID checks. No production migration was run.
- Local PostgreSQL and HTTP gates passed. The exact 0.2.8 ZIP passed the fresh Edge fixture and a 0.2.5 upgrade with encrypted vault reopening. npm.cmd passed 104/104 where npm.ps1 exited 1.
- Production Google acceptance, official signed Edge ID, 0.2.6 upgrade and complete interactive coverage are open. See the remediation report for ordered deployment and rollback instructions.

### Extension upgrade and session recovery follow-up
- Edge upgrade from 0.2.6 to 0.2.8 preserved encrypted fixture and pending local state. Packaged 0.2.9 passed expiry, mocked reconnect and disconnect-retention checks. Direct control evidence added to the matrix.
- Updated the backend lockfile for the moderate semver advisory. Retest audit reported zero known production dependency advisories. Live Google lifecycle and signed Edge acceptance remain open.

### Extension 0.2.10 sidebar and security verification
- Restricted the full-profile runtime operation and stopped automatic cloud refresh on local cache reads. Verified the packaged sidebar PDF and mock-message behavior, plus isolated monetization 49/49.
- Silent session renewal, final-version upgrades, live portals, cross-account data migration and residual security verification are still open. No production changes.

### Edge upgrade and résumé preview follow-up
- Exact 0.2.10 passed upgrades from 0.2.5 and 0.2.6, and default résumé preview plus byte-for-byte fixture attachment. Fixed legacy migration overwriting existing storage in 0.2.11.
- Silent Google renewal, real portal attachment acceptance, and account-scoped switching remain release blockers independent of the official Edge ID.

### Extension 0.2.12 renewal
- Implemented same-session renewal through an open exact-origin JobXApply website tab, with backend verification and no website refresh-token transfer.
- Independent refresh, account switching, mixed-key upgrade and authorized live attachments remain open. No production changes.

### Extension 0.2.13 closed-tab renewal
- Added a temporary inactive JobXApply tab when no site tab is open, with an exact-origin and same-session check before the website refresh runs. The extension still receives only an access token and verifies it with the backend. Build SHA-256 881186e7d78c8947fa1f12dcd9facf10700238b4dc9eb9cbaaf2b6829836906e.
- The native closed-tab Edge fixture timed out. The mixed-key browser fixture reproduced replacement of the current profile, personas, vault passcode, and pending state. The isolated current migration guard passed. Account switching and mixed-key acceptance remain open. No production changes.

### Mixed-key Edge upgrade
- Staged a distinct service-worker entry URL with the same guarded migration. Mixed-key restart passed in Edge from retained 0.2.5 and 0.2.6 in the staged experiment. Updated the packaging allowlist. Final ZIP deferred per release instructions.

### Extension scoped profile conflict repair
- Kept local drafts intact on conflict and failed profile writes. The conflict action uses the reviewed cloud revision, and successful responses check account and local draft snapshots before writing cache state.
- Focused conflict test and extension verifier passed. This fence covers the profile-save path. Full account storage partitioning, browser conflict acceptance, native renewal and Chrome manual verification remain open. No final release ZIP generated.

### Current extension release verification
- Edge conflict-control fixture passed. Native closed-site renewal still timed out. Consolidated the release report and updated the verified conflict controls in the matrix. No final package was generated.

### Organic marketing preparation
- Added ten marketing deliverables under docs/marketing, including 30 calendar entries and seven post drafts. Screened 52 distribution candidates with 43 HTTP 200 responses and nine HTTP 403 responses. Eligibility and promotional rules are pending where flagged.
- PASS local search distribution, public publishing, discovery rollout and acquisition browser checks. ATS returned results at 390 and 1440 px. Government resizer still overflowed at 390 px.
- Production home and ATS routes returned HTTP 200. The homepage still references the legacy social image and the versioned replacement returned 404. All campaign material remains local.

### Phase 2 marketing preparation
- Expanded the organic opportunity database with explicit lead and contact statuses. Confirmed Launching Next and Product Hunt free routes, SaaSHub's free-subdomain exclusion, Fazier's backlink requirement, and the developersIndia self-promotion rule.
- Added seven-day dashboard, zero-activity counters, recipient drafts and engineering acceptance criteria. Updated platform copy and held campus outreach pending owner-college exclusion. External activity remains unstarted.

### Brand-led marketing dry-run implementation
- Added a PostgreSQL-backed dry-run workspace, protected admin controls, consent snapshot and suppression, scheduled manual queues and rolling simulated counts. Live sending and publishing are absent. Migration has not been applied to production.
- Wired the consented ATS completion event and fixed resizer mobile footer overflow at 390 px. Dry-run, telemetry/UTM, search-distribution, publishing and mobile browser smoke passed.
- Public sender DNS returned NXDOMAIN during the probe. Production OG and Twitter still reference the legacy image and the replacement returned 404. See the marketing implementation handoff for exact setup and blockers.

### Marketing delivery foundation
- Added opt-in settings, signed unsubscribe and delivery/bounce webhook handling, approved template snapshots, a normalized delivery ledger, conditional follow-up, and UTC report checkpoints. Live remains disabled by default and separate from transactional mail.
- PASS isolated PostgreSQL 16 acceptance with migrations 03/04 applied twice, RLS and grant checks, HTTP authorization, backend restart, concurrent claims, ambiguous-send quarantine, safe retry, webhook verification, conditional follow-up, unsubscribe, reports and tagged analytics deduplication.
- PASS browser verification for local 1200×630 OG/Twitter JPEG and 320×240 JPEG exports at 360/390/414 px, with no horizontal overflow. The browser captured UTM and a single attributed ATS completion request. No production or external communications changes.

### Extension 0.2.14 device session candidate
- Replaced website-tab renewal with scoped rotating PostgreSQL credentials. Verified native Edge reads and renewal against local API/PG, packaged vault isolation across A and B, mixed-key upgrades, conflict controls and controlled attachments.
- Consolidated the release report. Chrome blocked popup navigation after CDP unpacked loading. Hosted Google and official signed build still need acceptance. No production actions.

## 2026-12-16 — Marketing Engineering Closure (Phases 1–5)
- **Phase 1:** Created `.agents/product-marketing.md`; reconciled template counts (12 Free / 16 Pro resume templates, 1 Free / 10 Pro cover letter templates) and removed AI/verified-percentile/terminal overclaims across `pricing.html`, `index.html`, `about.html`, `onboarding.html`, `features.html`, and `tools.html`; added `gov-resizer.html` card to `tools.html`.
- **Phase 2:** Enforced explicit consent (`jxa_analytics_opt_out === '0'`) + DNT/GPC across `attribution.js` and `JobXApplyTrackFunnel` (`shared-shell.js`); wired `attribution.js` & `analytics.js` across public landing pages; preserved `?plan=` across OAuth (`auth.js` -> `auth-callback.js`); fixed `admin-acquisition.js` and `admin-index.js` response bindings; added `environment` isolation and `rpvInr` to `backend/db.js`; added `utm_medium` paid-vs-organic classification and AI referrers in `backend/acquisition.js`.
- **Phase 3:** Removed artificial 3.2s loader and premature Pro wall in `onboarding.js` in favor of immediate goal-based routing; added feature-specific upgrade highlights and `"Continue with Free"` escape hatch in `JobXApplyPaywall` (`shared-shell.js`).
- **Phase 4:** Added unchecked-by-default marketing consent/withdrawal toggle (`#chk-settings-marketing`) in `settings.html` + `settings-2.js` wired to `POST /api/marketing/consent`; added reusable dry-run templates, `utm_content`, conditional follow-up fields, `opportunity-status`, and manual social `mark-published` in `backend/marketing-dry-run.js`.
- **Phase 5:** Rewrote public guide/roadmap/tool links from `noindex` workspace pages to `*-info.html`; added `index, follow` to `*-info.html`; standardized `INR` in `ats-checker.html`, LinkedIn `sameAs` in `index.html`, and concise `<title>` tags; updated `llms.txt`, `llms-full.txt`, and `<lastmod>` in `scripts/generate-sitemap.js` -> `frontend/sitemap.xml`; added `tests/marketing-closure.cjs`.
- **Verification:** `tests/marketing-closure.cjs`, `tests/marketing-attribution.cjs`, `tests/marketing-dry-run.cjs`, `tests/search-distribution.mjs`, and `scripts/secret-scan.js` all passed.

### Consolidated release acceptance
- Rebuilt the exact 0.2.15 ZIPs with unchanged SHA-256 d9478986c9b41abc6317c786b5c873419cae8c3680d61e97b0e4a51bea611d9b. PASS Edge delayed-fetch, offline recovery, account isolation, 0.2.5 upgrade, native device renewal, autofill, PDF and controlled attachment checks. No retained 0.2.6 build was available for this rerun.
- PASS combined PostgreSQL migrations and RLS, device replay/scope tests, campaign gating, 20-of-21 concurrent claim cap and signed mock webhook lifecycle. Fixed duplicate consent controls and stale legacy session/SEO fixtures. Provider readiness requires separate marketing credentials and webhook signing material.
- Read-only production probe returned 401 for the candidate marketing route and 404 for the versioned social JPEG. Sender DNS returned NXDOMAIN. No provider or scheduler setup was activated. See the consolidated release handoff for gate decisions and exact owner inputs.

### Optional Gmail API transport
- Added a send-only HTTPS adapter for the verified owner mailbox and provider-pinned campaign records. Gmail does not promote acceptance to delivery or schedule delivery-dependent follow-ups. Resend and transactional email remain separate.
- PASS mocked Gmail OAuth and send responses, kill switch, timeout handling, MIME and unsubscribe headers, plus isolated PostgreSQL provider separation and delivery-confirmation guard. Migration 05 and hosted OAuth were not applied or configured. No mail was sent.

### 2026-12-17 - Database release consolidation
- Prepared read-only preflight and postflight plus a single-transaction Supabase SQL Editor bundle under `backend/migrations/production-release/`. The five source migrations and bundle each passed two applications in disposable PostgreSQL. 26 → 35 public tables and all three synthetic users preserved. Confirmed effective grant detection, RLS, rollback on failed postcondition, and provider-specific claims. Existing deliveries default to Resend under migration 05.
- Backend status, authenticated profile, admin communications and scheduler tick passed with Gmail and Resend unconfigured, live delivery disabled and no delivery rows. Updated the release handoff. The three 0.2.16 ZIPs retained their existing SHA-256. No production action.

### Extension 0.2.15 synchronization integrity
- Reproduced 0.2.14 delayed pull overwriting a saved draft. Implemented revision-aware preview and commit, conflict retention, editor and account fencing, tracker revision comparisons, and removal of redundant activeTab.
- Exact ZIP passed controlled Edge race, persona, restart, account transition, preview and attachment fixtures. Exact 0.2.5 upgrade passed. The missing pristine 0.2.6 archive prevents its latest upgrade test.

### Final release handoff
- Recovered exact 0.2.6 archive from local Git objects and passed its mixed-key 0.2.15 Edge restart. Froze the 0.2.15 ZIP.
- Ran marketing browser and disposable PostgreSQL acceptance. Rehearsed all four release migrations twice in one cluster. Prepared handoff and Edge screenshots. Public social preview still showed the legacy image.

### 0.2.16 release-blocking disconnect repair
- The independent in-flight save fixture exposed outgoing vault replacement on 0.2.15 during disconnect. The authorized release-blocker exception allowed a workspace-generation fence before revocation and one replacement package.
- Exact 0.2.16 passed A → B → A with late save, pull and entitlement responses, authentic 0.2.5 and 0.2.6 mixed-key upgrades, sync integrity and repeated conflict controls. Final SHA-256 97c48a03a34a5838eb312192148f5783b668e04689b32df38681e4f5ac757e94.

### 2026-12-17 — Production transition and reliability

- Added fail-closed production startup validation, verified PostgreSQL TLS, exact CORS and Chromium IDs, Google-only checks and production-safe provider behavior. Added request deadlines, bounded operational metrics, DB readiness, single-flight telemetry and worker drain, and graceful shutdown.
- Reproduced PostgreSQL profile TEXT values losing revisions in the HTTP path, causing false 409s after the first write. Fixed profile decoding, removed the per-save full user scan and coupled the conditional profile write and timestamp update. Verified competing profile edits, account isolation and persistence across restart on PostgreSQL 16.
- Ran mixed workload at 1/5/10/25/50/100 VU plus a 60.5-second 50 VU soak. All 5,836 measured requests succeeded. The soak reached 64.5 requests/second at p95 51.7 ms. The short 100 VU stage reached p95 134.2 ms, with an earlier repeat at p95 398.4 ms. The 10-slot application DB pool reached its connection ceiling. The isolated burst produced three expected 429s and the other user remained responsive. Hosted checks were read-only.
- Fixed route smoke regressions in mobile navigation and grids, pricing labels, home/dashboard contrast and workspace account menu. Targeted Edge rerun had no horizontal overflow or serious/critical Axe findings on the six sampled routes. Strict CSP suite passed 28 routes.
- Rehearsed the SQL Editor release bundle and source migrations on disposable PostgreSQL. Reran payment, backend, extension artifact, device, sync, autofill and marketing checks. Preserved the current three 0.2.16 ZIPs. Public hosted checks used read-only requests. No deployments, production migrations, payments or provider sends.
- Wrote the local engineering handover at `docs/JOBXAPPLY_PRODUCTION_READINESS.md`. Hosted OAuth, signed extension, live integrations and production capacity remain gated in that report.

## 2026-12-17 — Frozen release candidate preparation

- Prepared the 127-path staging inventory and backend-first runbook in `docs/JOBXAPPLY_RELEASE_CANDIDATE.md`. Recorded the owner's database handoff and accepted restore risk. Production credentials and dashboards were outside the local verification.
- Versioned 40 HTML references to nine changed scripts under the previous immutable cache rule. Checked syntax, local imports, content versions and frozen archives in an isolated release copy. Clean backend dependency install passed.
- Added a focused disposable PostgreSQL mode and verified real Edge v0.2.16 worker saves at two revisions, stale conflict recovery, authenticated read and renewal. All three ZIPs retained the owner-provided SHA-256. Verified paused configuration with synthetic inputs and ran mocked Gmail, attribution, marketing closure and secret checks.
- Left the Git index empty for owner review. Production SQL, deployment and external activation were outside this operation.


## 2026-12-17 — Flagship product launch film production (isolated `media-production/`)

- Built an isolated Remotion + React + TypeScript video production pipeline in `media-production/` (gitignored; zero changes to `frontend/`, `backend/`, or `extension/`).
- Captured authentic local product workflows using Microsoft Edge + Playwright with a synthetic profile (`Mira Sen`, `mira@example.test`) and the frozen extension `v0.2.16` side panel on the Orbit Works demo application (`media-production/capture-extra.cjs`).
- Synthesized original royalty-free stereo soundtracks and UI interaction cues in Python (`media-production/audio/generate-audio.py`).
- Rendered and verified all 5 deliverables in `media-production/renders/`:
  - `JobXApply-Launch-Master.mp4` (1920×1080, 30 fps, 75.01s, 28.04 MB, H.264 + AAC)
  - `JobXApply-Social-Vertical.mp4` (1080×1920, 30 fps, 30.02s, 5.63 MB, H.264 + AAC)
  - `JobXApply-Teaser-Square.mp4` (1080×1080, 30 fps, 15.02s, 2.30 MB, H.264 + AAC)
  - `JobXApply-Hero-Loop.mp4` (1920×1080, 30 fps, 12.00s, 2.70 MB, H.264 muted)
  - `JobXApply-Hero-Loop.webm` (1920×1080, 30 fps, 12.00s, 4.17 MB, VP9 muted)
- PASS — FFprobe, `blackdetect` (0 black frames), `volumedetect` (`max_volume = -2.2 dBFS`), and visual inspection of extracted frames across all 8 master scenes, thumbnails, and social/teaser cuts. Documented in `media-production/documentation/`.
