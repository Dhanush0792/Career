# Evidence-based Check match for the JobXApply extension

Reviewed against c175a1b. Scope is the Check match result in Apply and its shared job assessment logic.

## Confirmed cause

In extension/sidepanel.js, runMatch calls JDMatcher.matchKnownSkills and renders its score and two skill lists. It rejects descriptions with zero recognizable skills, even if the job has clear education, employment or location requirements. The screenshot's 23% is therefore a skills score. The website's ATS Checker already uses frontend/assets/js/parsing/ats-assessment.js for weighted skills, experience and education. Its frontend parser and assessment helpers are the starting point for shared requirement evaluation. Profile completeness and document parseability should remain separate from job fit.

## 1. Extract requirements and map profile evidence

- Reuse the existing job-description parser and assessment helpers. Extend them to produce rows containing an excerpt, required/preferred/unspecified classification, category, normalized constraint, alternatives, and extraction confidence. Preserve context such as “preferred”, “equivalent experience” and “no sponsorship”. Distinguish application questions from JD requirements. Group alternatives as one requirement and deduplicate repeated clauses.
- Add a narrow adapter from the extension's synchronized Career Profile to the shared evaluator. Map structured education, dated roles, projects, certifications, languages, residence, location preferences, authorization records, notice and start availability. Use confirmed legacy values when structured data is absent, and retain evidence provenance. Treat absent, ambiguous and conflicting values as unknown. Exclude full street addresses, personal identifiers and demographic data from scoring.
- Keep the shared code canonical. Package its required dependencies into the extension with the allowlisted packager and load it locally. Keep the existing skill helper for resume tailoring and cover letter generation until those consumers are independently migrated.

## 2. Evaluate each dimension

| Dimension | Proposed weight | Evidence rules |
| --- | ---: | --- |
| Required skills | 30 | Use confirmed skill aliases and evidence from work or projects. Score required alternatives once. Credit related skills partially when the evaluator can explain the relationship. |
| Relevant experience | 25 | Compare overall and role-specific minimums separately. Merge overlapping dated periods. A project can support practical skills without counting as employment tenure. Unscoped total years cannot establish Java or backend tenure. |
| Education | 15 | Compare degree level, eligible disciplines and completion date. Treat an in-progress degree as meeting only clauses that allow it. Apply explicitly allowed equivalent experience through the same alternative group. |
| Location, work setup and eligibility | 15 | Separate office location, remote-residency limits, relocation and work authorization for the named country. Match sponsorship conditions only against confirmed answers for that country. |
| Other explicit conditions | 10 | Evaluate licenses, credentials, language level, notice period, start date, shifts and travel as explicitly stated. Show pay alignment only when currency, period and amounts are comparable. Unsupported clauses remain visible for review. |
| Preferred qualifications | 5 | Evaluate optional requirements here, including preferred skills, education and credentials. Preferred gaps never trigger a mandatory warning. |

## 3. Score and explain uncertainty

- Each requirement yields Meets, Partially meets, Does not meet, or Unknown, with a JD excerpt and the relevant profile evidence. A confirmed shortfall differs from an unanswered or unsupported item. Use 1, 0.5 and 0 for evaluated rows. Unknown rows remain in the coverage denominator and outside the point estimate.
- Normalize over applicable dimensions, then distribute each dimension's weight equally among its distinct requirement groups. Report the weighted profile match for evaluated requirements and report weighted evidence coverage alongside it. For example, 70% compliance across 80% of the applicable weight displays as “70% match · 80% assessed.” Suppress the headline score below a proposed 60% coverage threshold, when a mandatory constraint remains unknown, or when the JD yields no supported requirements. Show available evidence even without a headline.
- Give confirmed mandatory conflicts a persistent “Required condition not met” callout above the score. Show unresolved mandatory conditions as “Eligibility needs confirmation.” Use these labels for explicit job requirements. Keep the score advisory and preserve the user’s ability to proceed.
- Version the scorer and validate the proposed weights and threshold against the acceptance fixtures before release. Keep document readiness and the website ATS workflow independently testable.

## 4. Surface the result in Apply

- Reuse the existing match card in extension/sidepanel.html and sidepanel.css. Put required conflicts and confirmations first. Show the headline, evidence coverage, and one compact row per applicable dimension. Expand each row to see the JD clause, profile evidence, and next action. Send missing profile fields to the relevant Career Profile section.
- Use the currently selected job and active profile. Invalidate the result when either changes or the JD is edited. Keep the current server-side ats_match authorization, completion and release behavior. Do not charge for failed parsing, stale runs, or empty assessments. Do not transmit additional profile data for local scoring.
- Keep no-description and plan-limit states readable. A JD without a skills list can still produce an assessment from other identified requirements.

## 5. Acceptance checks

- Add focused cases to backend/ats-assessment-test-suite.js and exercise the existing extension verifier and Edge fixture. Use the supplied SDE JD and fictional candidates. A candidate with Java and Spring Boot, an accepted ECE degree, and one confirmed relevant year should receive credit for the skills and degree and a clear shortfall against the three-year requirement.
- Verify a retail role without technical keywords, missing profile evidence, overlapping employment, degree-or-experience alternatives, graduated versus in-progress status, remote work limited to a specific country, authorization in a different country, sponsorship conflict, and zero-day notice. Adding a preferred skill must never clear a required gap.
- Verify deterministic results with repeated JD lines, capitalization changes, and reordered sections. Confirm that name, email and resume formatting cannot increase fit. Verify no false 100% on sparse inputs and no quota duplication after retry. In Edge, verify explanations, narrow-panel layout and stale results after navigation. Rebuild and test the packaged extension after implementation.
