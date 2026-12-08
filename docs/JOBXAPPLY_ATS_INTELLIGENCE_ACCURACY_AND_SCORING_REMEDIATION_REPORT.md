# JobXApply ATS Checker accuracy and scoring remediation

## Reproduction and scope

Chrome ran the previous website assets against the original one-page resume PDF and the supplied SDE listing. The listing formatted with Markdown labels reproduced **63%** with **Backend Developer** selected. Leaving the previous page on its automatic selection produced **68%**. The six recorded dimensions matched the reported 63% run. The old Backend Developer summary also reproduced the unsupported preset-claim defect. The reported eight matches and 18 bullets came from the brief. The original report and retail listing were not supplied in this chat, so the nontechnical comparison uses an independent retail management listing.

The replacement ATS Checker produces **26% job compatibility** and **94% ATS readiness** on the same PDF and SDE listing. Job compatibility has 95% default-weight coverage and readiness has 85% coverage. Those scores answer different questions, so the legacy 63% does not use the same scale or criteria. The original resume was accessed locally and stays outside the repository.

## Root causes and changes

| Stage | Previous behavior | Revised behavior and source |
| --- | --- | --- |
| Listing title and role | The page used the shared preset-driven role heuristic and displayed the inferred preset. Markdown could obscure the explicit label. | The page uses the original title from `jd-parser.js` and displays the mapped role separately. Manual overrides remain explicit. |
| Skills and alternatives | Shared scoring mixed required, preferred and preset terms. The prior matcher treated all OR groups as required and could combine individual and group credit. The taxonomy mapped Agile and Scrum to Project Management. | The JD parser keeps strength and local AND/OR distinctions. `ats-assessment.js` evaluates groups once, keeps preferred skills separate, excludes negated requirements, and emits source evidence with match statuses. |
| Experience and education | The score used keyword presence and title heuristics, with no dated relevant-work or discipline comparison. | The assessment uses parsed employment types, conservative dated intervals and overlap deduplication. Education checks accepted degree disciplines and distinguishes an explicit match from an unverified equivalent. `resume-parser.js` handles the discipline on a separate line. |
| PDF and contact | The legacy score started parseability at full marks, while PDF reading order could place the name on the same line as contact details. | Readiness distinguishes readable text and recognized sections from layout properties that were not verified. Contact parsing handles a conservative name prefix before the email. |
| Contribution quality | `scoreResumeData` classified some bullets outside the relevant sections and emphasized metrics and senior verbs. | The new assessment counts action-bearing statements in experience and projects and considers clarity, context and outcomes. It does not count certifications, skills or languages as accomplishments. |
| Summary and transfer | `analyzeSummaryFourLines` returned role presets with candidate-shaped claims. The page advertised inserting missing keywords. | The old summary preset strings and unused function were removed. ATS Checker reuses the role-based summary library with extracted resume records and explicitly evidenced skills. Builder transfer confirms a separate draft with extracted record counts. The Career Profile handoff retains its existing review step. |
| UI | One compatibility ring mixed document quality and job fit. | `ats-checker.html` shows distinct scores, applicable weights, eligibility gaps, supporting excerpts, separately labeled skills and qualifications for manual review. |

## Original SDE PDF

The browser extracted text in usable section order and recognized name, email, phone, links, education, two work records, two projects, skills and two certification entries. It identified four work contribution statements and six project statements. No visual layout score was inferred from text extraction alone.

| Legacy dimension | Value | Revised compatibility dimension | Value |
| --- | ---: | --- | ---: |
| Parseability and formatting | 100% | Required skills | 39% |
| Job title alignment | 50% | Relevant experience | 0% |
| Keyword and skill coverage | 50% | Role and responsibilities | 0% |
| Placement and density | 94% | Preferred skills | 11% |
| Achievement quality | 8% | Education | 100% |
| Completeness and hygiene | 85% | Other stated conditions | Not scored |
| **Legacy overall** | **63%** | **Job compatibility** | **26%** |

The exact displayed title is **Software Development Engineer (SDE)**, with normalized role **Software Development Engineer**. The listing's full-time and location labels are displayed as job facts. The main eligibility finding is that the PDF contains freelance and internship records but does not document three years of qualifying SDE employment. Its B.Tech discipline falls within the listing's stated alternatives and satisfies the education check.

- The required list records Java, SQL, PostgreSQL, Git, GitHub, problem-solving and OOP as matched or equivalent. Data Structures offers partial evidence toward the combined DSA requirement.
- Python, Spring Boot, REST APIs, microservices, software testing, debugging, communication, teamwork, Agile, Scrum and analytical skills were not established by the PDF evidence used for those requirements. Generic API testing does not establish REST API development.
- Azure satisfies the preferred AWS-or-Azure group. A second missing AWS entry is unnecessary. Mockito and JUnit remain separate preferred qualifications with insufficient evidence, along with the other unmatched preferred technologies.
- Responsibilities such as code review and collaboration remain listing responsibilities. Open-ended requirements that cannot be evaluated deterministically are presented for manual review.

## Recommendations and evidence

The legacy preset could suggest experience with distributed systems, microservices, Redis or asynchronous messaging and include unsupported performance or deployment outcomes. The replacement prioritizes the experience gap and required skill evidence. It suggests clarifying existing work only when the applicant can substantiate it. Preferred gaps are shown separately. The revised result preserves the candidate's current summary and offers up to three prose alternatives for review.

All generated factual summary clauses use one of four sources. Education clauses read the parsed degree and institution. Work clauses read a documented role and organization. Project clauses read the recorded project title. Skill clauses use direct, non-negated, non-exposure-only skill entries and preferentially order relevant corroborated skills. A role-focused alternative can state a target as an intention. It cannot use that target as evidence of experience. Dates, production scale, business metrics, seniority and certification claims are not generated by these alternatives.

## Methodology

Compatibility uses the default weights of 35 for required skills, 25 for relevant experience, 15 for role and responsibilities, 10 for preferred skills, 10 for education and 5 for other explicit conditions. Applicable dimensions are renormalized. Exact and equivalent evidence earn full credit, partial skill evidence earns half credit, and unconfirmed or missing evidence does not earn credit. For dated employment shortfalls the credit reflects the fraction of the minimum supported by relevant, non-overlapping months. A disclosed upper-bound mismatch is not credited as meeting the experience range. Required and preferred experience are evaluated separately. No hard cap is applied.

Readiness separately assesses observed structure, layout where supportable, contribution descriptions, core sections, and contact/text hygiene. On the original PDF, the structure, sections and contact/text checks earned 100% and contribution descriptions earned 81%. Layout remained unverified. Both methods are deterministic heuristics and do not model any employer's proprietary ATS.

## Verification

- **PASS** — The baseline and corrected browser flows used the original PDF and supplied SDE listing. PDF and pasted extraction both yielded 26% compatibility. An independent retail listing yielded 0% with the same technical resume and did not produce inventory, sales or leadership claims. The independently generated technical fixture produced 53% across PDF, DOCX and pasted text.
- **PASS** — `node backend/ats-assessment-test-suite.js` covers Markdown, long listings, separate required and preferred groups, explicit alternatives, Java versus JavaScript, qualified and negated statements, date overlap, career changes, internships, freelance records, sparse data and evidence-only summaries.
- **PASS** — `node backend/parsing-eval-suite.js` passed 10 unit, 2 adversarial and 6 round-trip checks. The fixture aggregate measured 95.26% resume skill F1 and 98.22% required JD skill F1. Compared with the historical report, the expanded taxonomy and more conservative extraction trade some aggregate precision for the distinctions required here. The benchmark remains limited to its fixture labels and is not an accuracy guarantee.
- **PASS** — Signed-in synthetic Chrome verified cancellation and confirmation of the Builder handoff. The created draft kept its original summary and excluded the missing listing skills.
- **PASS** — Resume builder API 48/48, role intelligence suite, and extension verifier 104/104. The extension’s own scoring entry point was not replaced.
- **PASS** — Chrome at 1366×768, 1440×900, 1920×1080 and 390×844 showed no horizontal overflow or page errors. Axe reported a moderate landmark warning in the shared navigation, with zero serious or critical violations on this results view. Chrome synthetic screenshots contain only fixture data. [Desktop screenshot](/C:/Users/Desktop/.codex/visualizations/2026/12/06/01a24b54-4d52-7820-8d3a-77d464b48f7b/jxa-ats-remediation-desktop.png) and [mobile screenshot](/C:/Users/Desktop/.codex/visualizations/2026/12/06/01a24b54-4d52-7820-8d3a-77d464b48f7b/jxa-ats-remediation-mobile.png) are in this chat's local artifact folder.
- **Measured** — The revised synthetic technical parse and assessment averaged about 5–7 ms in Node. Local browser runs took about 0.7 seconds for pasted text, 0.9–1.0 seconds for the synthetic DOCX/PDF, and 1.0–1.1 seconds for the original PDF, including the existing UI delay. These figures are local samples.
- **PARTIAL** — Full natural-language interpretation, nested mixed logic, undocumented equivalents, eligibility based on personal circumstances, uncommon qualifications, incomplete employment dates and scanned documents still need review. OCR and production verification were outside this test run. Exact comparison with the supplied retail JD and original report remains blocked by their absence. Work remains local under the brief’s approval constraint.
