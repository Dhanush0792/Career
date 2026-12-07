# Known issues

## Confirmed in local source or test execution

- ATS analysis has a catch-all toast that attributes scoring failures to resume format in `frontend/ats-checker.html`. The source also contains invalid-JD handling. Its existence does not establish that all invalid input is rejected.
- Free catalog promotional text describes five tailored exports while structured limits specify two tailored resume and two tailored cover letter exports. Verify actual enforcement and displayed copy before changing either.
- Job Discovery is behind a Launching Soon overlay and contains sample listings.
- The Resume Builder suite reached local assertions but aborted on a hard-coded Antigravity output path outside the workspace. Prior PASS claims do not establish current PDF acceptance.
- The README predates the production PostgreSQL and Google OAuth architecture.

## Owner-observed symptoms awaiting current reproduction

- Resume Studio rendered experience as `[object Object],[object Object]`, omitted experience descriptions and Projects, doubled the CGPA denominator, appended days to “Immediately”, and miscategorized skills. Certification classification may have improved. Recent local commits include normalization fixes. Check clean and legacy drafts, profile mapping, preview, LaTeX and PDF before concluding which symptoms remain.
- ATS Checker matched only three skills despite explicit resume evidence, repeated generic missing terms, mishandled mandatory/preferred/alternative requirements, questioned column layout incorrectly, misread bullets, metrics and summary, gave generic SDE recommendations, and accepted an unrelated ocean article as a JD. Reproduce with anonymized fixtures and isolate parser, matcher, diagnostics and UI behavior.
- Historical reports mention legacy styles, fonts, navigation, cramped controls, sync indicators and disconnected controls. Verify per page in an authenticated browser. The approved design report's PASS labels are historical.

## Deployment and launch verification

Local source and public responses alone cannot establish a deployed revision or authenticated behavior. Verify Netlify and Render revisions independently. Confirm hosted database role privileges and migration state, OAuth publication and redirects, modern Supabase key compatibility, formal extension packaging and official IDs, and legal disclosures. Treat legal operator disclosures as a possible launch blocker pending owner-supplied facts.
