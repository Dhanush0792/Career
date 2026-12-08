# Role-based resume intelligence and ATS readiness

## Architecture and coverage

Resume Studio previously used a small native role list and a single deterministic summary fallback. The shared resume engine already owned canonical records, overlap-aware employment classification, visibility, template routing and export. Standalone ATS evaluates a JD and remains separate. The new readiness assessment runs on the same normalized draft as the Studio preview.

- `frontend/assets/js/resume-roles.js` defines 300 distinct role IDs across 25 categories. Every role inherits one of 25 category packs with a writing prompt and example skills. Java Developer, SEO Specialist and Accountant have explicit skill overrides. The catalog is versioned and contains aliases including SDE, QA, BPO, HR and ECE.
- `frontend/assets/js/resume-intelligence.js` provides bounded alias, category and typo search, evidence-based summary alternatives and readiness checks. Includes nine selectable experience categories and reuses the engine's duration and internship evidence. Senior is a suggested experience band and never becomes a leadership claim.
- `frontend/assets/js/resume-intelligence-ui.js` adds keyboard-accessible role selection, custom titles, explicit summary application and undo, and an experience or project bullet editor. The editor lets users write, confirm, add or replace a bullet on an existing selected record. Role skills are labeled as existing matches, other saved skills or skills to review. The guidance never writes skills into a draft.
- `frontend/resume-builder.html` connects the controls and score to the current preview. `frontend/assets/js/resume-engine.js` preserves the saved experience category. Older drafts continue to use their saved free-text role and summary.

## Readiness scoring

Evaluates structure (25), content (25), role relevance (25), relevant completeness (15) and contact (10). Inapplicable checks are excluded. Custom or ambiguous roles receive a document-only assessment with disclosed coverage. A draft without any visible education, employment or project record stays unassessed. Visible sections and selected records determine evidence, and optional certifications, links and full-time employment do not count against an otherwise applicable early-career draft. Each failed check yields a corresponding review action. The breakdown lists strengths and scores, uses 20 segments and refreshes after 350 ms. It makes no network request or quota claim.

## Verification

- PASS — `node backend/resume-intelligence-test-suite.js` checked catalog uniqueness and references, role aliases, ambiguous and custom roles, all nine experience categories, sparse and hidden records, strict Java matching, existing draft text and HTML, LaTeX and PDF across all six templates. The combined search, suggestions and assessment probe averaged about 2.25 ms over 500 iterations on the local machine.
- PASS — Resume/API 48/48 and extension 104/104. Those checks exercise existing authorization contracts. The new UI does not introduce a new entitlement check or weaken an existing one.
- PASS — Chrome with a synthetic profile verified alias and keyboard selection, summary application and undo, required confirmation before applying a project bullet, draft reload, experience category, live readiness and its breakdown. Checked 390, 1366, 1440 and 1920 px for overflow. Hosted authentication, actual paid accounts and audited fonts were outside this fixture. Axe still flagged contrast, visible-label mismatch and redundant alternative text in the page.
- Inspected the browser screenshot and checked text extraction in two synthetic PDF exports. [Chrome readiness](<C:/Users/Desktop/.codex/visualizations/2026/12/06/01a24b54-4d52-7820-8d3a-77d464b48f7b/role-readiness.png>) · [F01 PDF](<C:/Users/Desktop/.codex/visualizations/2026/12/06/01a24b54-4d52-7820-8d3a-77d464b48f7b/role-readiness-F01.pdf>) · [E01 PDF](<C:/Users/Desktop/.codex/visualizations/2026/12/06/01a24b54-4d52-7820-8d3a-77d464b48f7b/role-readiness-E01.pdf>).

## Open acceptance items

Category packs provide a starting point. Distinct per-role responsibility, achievement and certification packs, education relevance and richer template recommendations remain open. The bullet tool guides manual composition and confirmation. It has no automatic responsibility library. The three summary styles share composition rules and identical outputs are deduplicated. Role history, late-bound content packs, cross-device persistence and sharing the catalog with the packaged extension remain open. Assessment excludes actual exported PDF inspection and employer-specific scoring. It does not yet flag every requested concern, including all date inconsistencies and rejected link details.

Local changes only. Before a release, verify authenticated flow and accessibility, assess coverage across the remaining professions, inspect real exports from the approved deployment and confirm marketplace compatibility. The brief expressly withheld commit, push and deployment approval.
