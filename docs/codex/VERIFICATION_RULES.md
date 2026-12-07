# Verification rules

Reproduce the reported behavior and identify the root cause before changing code. Implement the smallest complete repair. Run focused tests, exercise the actual browser or API flow and inspect its outputs. Check adjacent behavior, existing records and unauthorized paths where relevant. Keep unrelated and previously verified areas out of scope.

- Resume. Inspect PDF pages and extracted text for each affected path, including legacy drafts. Compare against approved LaTeX references and check preserved records and punctuation.
- UI. Compare browser screenshots with approved HTML. Check responsive layout, font loading, overflow, focus, console and accessibility.
- Backend. Verify actual responses, authorization and persistence. Use disposable data in an authorized test environment.
- Sync. Confirm state after refresh, reopening and extension reconnect. Check old records and truthful failure states.
- ATS. Use positive and invalid inputs, technical and nontechnical JDs, and observed evidence behind each score. Avoid tuning scores to hide extraction errors or implying proprietary ATS equivalence.

Root `npm run test:extension` runs the active extension verifier. Backend includes resume, parsing, entitlement, payment, legal, acquisition, feedback and PostgreSQL suites. `tests/prepub-e2e-suite.js` and the workspace browser QA skill cover broader flows. Check environment and output paths before executing tests. Record actual commands and outcomes. Use PASS, FAIL, PARTIAL, BLOCKED or NOT VERIFIED. Keep local implementation, local tests and production behavior independently evidenced.

Report the defect, root cause, change, files, tests actually run, remaining limits and exact next action. Avoid unsupported readiness figures and record material changes or decisions in the work log.
