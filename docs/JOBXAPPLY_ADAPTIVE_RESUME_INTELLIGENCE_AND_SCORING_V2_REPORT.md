# Adaptive Resume Intelligence and Evidence-Based Scoring V2

## Root cause and reproduction

A synthetic Java Developer draft reproduced the reported five perfect subscores on revision 62f529f. It used a name, email, short summary, B.Tech, one credential and listed role skills, with no work or project descriptions. The exact saved draft from the screenshot was unavailable. On the same synthetic draft, the previously deployed improvement scored 88. V2 assesses **27/100 provisionally**, with **83% coverage**. The same draft with two contextual project contributions scored **78/100 provisionally**. These are rubric results, not targets for any applicant.

| Finding | Evidence | Repair |
| --- | --- | --- |
| Content quality could score 25/25 without practical content | Historical `resume-intelligence.assess` skipped checks when no experience/project records or bullets existed | Fixed weights for specificity, clarity, context and contribution. Missing practical evidence remains applicable |
| A template earned full structure/formatting credit | The old check used the presence of a template ID, a recognized section and absence of common placeholder text | The source awards heading points only. PDF extraction, order, bounds and typography wait for actual export |
| Role relevance accepted a bare skills list | Historical role checks compared aliases and counts without evidence provenance | Declared, credential and applied evidence are distinct. Relevant application has its own five points |
| Explicitly clearing an editor field could recover data from the profile automatically | Falsy contact overrides fell back to the profile during normalization | Explicit empty name, email, phone, target role and headline are retained in the selected document |
| Hidden content could influence composition | The adaptive line estimate counted selected records but did not account for hidden or omitted sections | The line estimate and source assessment use the selected section order and visibility. Automatically generated copy also excludes hidden source records |
| Absence markers could become headings or entries | Canonical experience and project normalization accepted absence labels as titles | Narrow filtering removes these markers from generated rows. Existing profile storage is unaffected |
| PDF assessment had no revision binding | Preview emitted a model and export handled only download | Preview emits a revision, edits clear displayed assessment immediately, and validation is discarded if the revision has changed |

### Evidence for the comparison

| Dimension | Maximum | Sparse provisional | Same resume with two project contributions |
| --- | ---: | ---: | ---: |
| Document structure and parseability | 20 | 3 | 3 |
| Professional content quality | 20 | 2 | 18 |
| Evidence and demonstrated competencies | 25 | 0 | 25 |
| Target-role relevance | 15 | 8 | 12.5 |
| Career-stage completeness | 10 | 4 | 10 |
| Contact and data integrity | 10 | 10 | 10 |

The sparse score comes from distinct headings, a short introductory statement, declared skills, the chosen role, education and syntactically usable contact information. It gets zero for practical application and no PDF points. The paired variant adds two actual fixture sentences about a Java records portal and SQL checks. Their actions, context and deliverable provide the additional content and evidence points. Java is in the role pack, while the fixture does not gain aligned application credit merely for adding a second technology. Document geometry remains pending in both source-only runs.

## Public research and implications

- Jobscan compares a resume with a specific posting. Vacancy compatibility stays in ATS Checker and the extension, independent of Resume Studio's general assessment. [Jobscan tutorial](https://www.jobscan.co/jobscan-tutorial)
- Resume Worded describes weighted checks with itemized feedback. This implementation publishes the points, check IDs and improvement actions for its own rubric. [Resume Worded scoring documentation](https://help.resumeworded.com/article/33-how-is-my-score-calculated)
- Enhancv publicly describes reviewing content and layout. A meaningful bullet, a valid file and a supported template provide different types of evidence. [Enhancv Resume Checker](https://enhancv.com/resources/resume-checker/)
- Teal distinguishes its foundational resume score from its job match and shows suggestions within the builder. JobXApply keeps editor destinations next to source checks. [Teal Resume Analyzer](https://help.tealhq.com/en/articles/9524748-using-the-resume-analyzer)
- Novorésumé's student guidance presents coursework, projects and activities as alternatives to employment. The evidence checks accept those pathways. [Novorésumé student guidance](https://novoresume.com/resume-templates/student)
- Greenhouse distinguishes attaching a file from successfully importing its details and documents formatting-related failures. JobXApply therefore checks recoverable text, order and layout after exporting. [Greenhouse parsing documentation](https://support.greenhouse.io/hc/en-us/articles/200989175-Unsuccessful-resume-parse)

No proprietary formula, content or design was reproduced.

## Architecture and scoring specification

Career Profile and saved draft overrides feed the common browser/Node `normalizeProfileToResume` implementation. The existing classifier merges overlapping dated intervals and the expanded guidance distinguishes freelance, internship and vocational pathways. A suggested senior stage requires a documented role signal in addition to duration. The editor continues to accept an explicit career-stage selection, including returning and career-transition options. New drafts receive a suggested section order. Existing drafts retain their stored order and users can reorder or hide sections in the existing controls. The chosen six-template family is honored and source data is retained.

The readiness library generates stable section/record references for deduplicated statements and distinguishes self-declared skills, credentials and applied evidence. Checks evaluate the selected document. Typing dispatches a pending event before the 80 ms preview debounce. The scoring view waits another 300 ms and consumes the same normalized model used for preview. The PDF export endpoint and quotas remain in place. After download starts, the browser lazily loads the pinned PDF.js reader and compares annotations, text fragments, heading order and basic text geometry from the actual export. The comparison is local and retained only for the matching in-memory revision.

Each check includes its ID, weights, status, earned points, applicability, source references and action. The specification lists all 23 checks across document structure (20), professional content (20), demonstrated evidence (25), target-role relevance (15), career-stage background (10), and data integrity (10). Missing evidence remains in the denominator. No score credit is given to pending PDF checks or an unknown role. An intentionally excluded introduction can be non-applicable when practical content and other sections provide context. Its points are removed from the applicable maximum, rather than reassigned to a different dimension. The displayed score floors the aggregate percentage. Coverage and the potential score use the same applicable weight. An automated fully satisfied fixture reached 100 with complete evaluation coverage.

Career guidance asks optional questions about actual contributions, tools and outcomes. Users can dismiss optional advice without changing the score. Role-based summaries use selected records and display replacement text before application. A draft switch, role change or template switch does not overwrite manually entered summary text. Recommendations link back to the relevant editor control.

- [Machine-readable check specifications](ats-readiness-v2-scoring.json)
- [Machine-readable benchmark results](ats-readiness-v2-benchmark.json)
- [Benchmark and fixture generator](../backend/resume-readiness-benchmark.js)
- [Shared evidence, composition, and scoring engine](../frontend/assets/js/resume-readiness.js)

## Verification

- **PASS** — 144 deterministic synthetic fixtures across 12 occupations and 12 scenarios, split across eight development and four held-out occupational families. The 12 paired skills-only versus project comparisons ranked in the expected direction, including all four held-out comparisons. Empty sections, hidden or unselected evidence, duplicates, unrelated skills, metrics added alone, clipped or failed document checks, and template switches were covered by assertions. This is internal calibration against a directional rubric. No independent recruiter judgments, adjudicated false-positive/negative rates or hiring outcomes are available.
- **PASS** — The Resume Builder API suite passed 48/48, including Free/Pro gates and LaTeX. The role intelligence suite, ATS assessment suite and extension verifier 104/104 passed. Chrome ATS Checker retained the existing SDE result across PDF and pasted text, and equivalent synthetic PDF, DOCX and pasted inputs scored alike.
- **PASS** — Resume Studio Chrome covered role selection, experience selection, optional questions, summary confirmation and undo, explicit bullet confirmation, manual summary persistence, draft reload, recommendation navigation, responsive layouts and exported-PDF text validation. Editing during export prevented the older validation result from attaching to the new revision. Browser used synthetic auth and profile/export requests; the export response used the actual vector PDF generator. Axe still reports serious contrast and visible-label/accessibility-name mismatches on the Studio page.
- **PASS** — Exported and inspected 12 synthetic samples covering every existing template. Thirteen PDF pages had selectable text and text blocks within page bounds, including a two-page experienced resume. A contact-only PDF is not represented as a completed professional document. Sample PDFs and rendered previews are included as local artifacts.
- **Measured** — See benchmark JSON for median and p95 normalization-plus-assessment time. The benchmark used one local environment; it does not establish performance on older or mobile hardware.

## Remaining limits and release

The implementation provides source-level content states and supports imported, suggested, confirmed and unavailable states in the helper. Individual provenance and recommendation dismissal are not durably stored across devices. The PDF validator checks selectable text, expected fragments, annotations, heading order and line geometry heuristics. It is not a universal parser and does not verify external link availability, exact typography equivalence or every possible layout anomaly. Full visual matching against the approved references across every typography combination and production sign-in and sync were not performed. The first four improvements are shown in the expanded panel, with more available below. Summary and writing checks are deterministic English-language heuristics.

Scope includes the Resume Studio, shared readiness code and its browser/Node consumers. Vacancy-specific website scoring keeps the prior local ATS remediation path. The browser extension workflow and export/security policies were preserved. No production changes, commit, push or deployment were made per the brief.
