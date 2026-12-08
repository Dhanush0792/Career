# JobXApply intelligent autofill and unified application workflow

December 8, 2026

## Root causes

- The Greenhouse full-name mapping targeted both split name controls in three mapping sources. The fill loop could claim those controls before resolving first and last name separately.
- The dropdown helper searched document-wide option text, accepted loose matches and could count entered search text as selection. A nested native select also contributed all its option text to its field label, which made the degree label unrecognizable.
- Autofill had separate launch paths. The popup displayed a synthetic progress bar and the side panel primarily received the outcome. In the old flow, generic file heuristics could select stored documents without a separate document approval.
- The side panel could generate and copy cover letters, but lacked PDF export and explicit cover-letter delivery.

## Local implementation

- `extension/content.js`, `extension/shared.js` and `database/portal-maps.json` now separate Greenhouse name fields. The executor checks explicit field semantics, labels and constrained portal selectors. Structured education and employment data stay distinct. The executor preserves existing values and routes high-risk screening answers to manual review.
- `extension/content.js` handles native selects, simple radio groups and accessible listbox-backed comboboxes. It searches within the linked options, checks exact or specifically recognized equivalents and verifies selection. The school fallback requires an explicit Other option and a distinct custom institution field. Typing writes progressive values into the real field and honors reduced motion. The run reports typing, searching, selecting and per-field outcomes.
- `extension/background.js`, `extension/workspace-page.js`, `extension/popup.js`, `extension/sidepanel.js` and `extension/sidepanel.html` connect quick autofill to a per-tab preparation run with progress, stop and an unresolved-field list. The popup requests the browser's side panel from the click event. The floating button requests it through the worker and the existing workspace entry remains available. Basic autofill uses the existing authorization and settlement calls. The existing Tracker integration attempts a new `preparing` entry for an identified company and job, with persona and fill count, and leaves existing entries untouched.
- `extension/sidepanel.html`, `extension/sidepanel.js`, `extension/resume-pdf-builder.js`, `extension/targeted-resume-client.js` and `extension/content.js` connect editable cover letters to PDF preview/download, explicit matching PDF attachment and insertion into a matching empty textarea. The existing targeted resume and cover-letter generation paths and plan checks are reused. Files are matched by purpose and existing files are preserved. The extension reports browser file selection and leaves portal upload status to the portal.
- Existing local popup dimension edits in `extension/popup.html`, `extension/popup.js` and `extension/sidepanel.css` were preserved. No sidebar design or navigation changes were made.

## Verification

| Check | Result |
| --- | --- |
| Extension regression verifier | PASS. `node extension/test-verifier.js` passed 104 of 104 checks. |
| Microsoft Edge 158 unpacked extension | PASS. `node tests/extension-autofill-edge.cjs` used an intercepted Greenhouse-origin fixture and fictional records. Confirmed distinct first and last names, existing email preservation, city alias selection, school Other/custom entry, native degree selection, intermediate typing events, sponsorship left empty, and zero fills on rerun. |
| Document delivery in Edge | PASS. The fixture placed a generated test PDF in the cover-letter field, kept the resume field empty, rejected replacement of the existing file, inserted text only into the empty cover-letter textarea and observed zero form submissions. Employer upload acceptance was outside the fixture. |
| Timing | Five field outcomes marked filled in 1,875 ms, measured around the content-script request in the final Edge fixture run. This includes the bounded initial school search before Other and does not measure hosted authorization or job detection latency. |
| Static checks | PASS. Changed extension JS syntax checks, portal-map JSON parse and `git diff --check`. |

Before and after show the same fictional fixture before and after the run. They show the filled state and do not represent screenshots of the prior extension version.

- [Before autofill](C:/Users/Desktop/.codex/visualizations/2026/12/06/01a24b54-4d52-7820-8d3a-77d464b48f7b/autofill-fixture-before.png)
- [After autofill and document selection](C:/Users/Desktop/.codex/visualizations/2026/12/06/01a24b54-4d52-7820-8d3a-77d464b48f7b/autofill-fixture-after.png)

## Remaining work

- **Partially verified.** The worker, popup, side panel and tracker integrations are implemented locally. The Edge fixture drove the content-script request directly. It did not verify live panel opening from each trigger, synchronized account or persona transitions, hosted plan authorization, live progress rendering, or tracker persistence. Verify those with a disposable Free account and a disposable Pro account in a permitted environment.
- **Partially implemented.** Existing recognizable education groups can be filled conservatively. Automatic Add Another, comprehensive repeatable employment or project records, per-field retry, application-specific edits and profile-write confirmation still need implementation. The tracker snapshot does not yet update continuously or capture approved documents and match estimates.
- **Unsupported in this pass.** Unlinked custom widgets, iframed form execution, generic multi-selects and complex consent or eligibility questions require manual review. Cover-letter PDF export uses Helvetica with a limited character set and reports unsupported characters. Text copy and insertion preserve Unicode. There is no dedicated existing cover-letter file picker in the sidebar.
- **Not verified.** Live IMC Greenhouse, Lever, Workday and Ashby application forms, marketplace packaging and employer upload acceptance. Start with the original IMC form only if it is accessible and testing is permitted. Use controlled fixtures for write tests or attachments, and verify the visible form immediately before any manual submission.
- Changes are local. The current task authorizes local work only. A package release and publication require owner approval.
