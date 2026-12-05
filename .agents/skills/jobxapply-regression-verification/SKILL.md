---
name: jobxapply-regression-verification
description: Root-cause analysis, automated test execution, cross-page consistency checks, security preservation, and evidence-based reporting for JobXApply.
---

# JobXApply Regression Verification

## Verification Gates

1. **Automated Test Suites**:
   - Run `npm test` (`node extension/test-verifier.js && cd backend && node test-suite.js`) or relevant backend/extension tests after functional or shared-shell changes.
   - Run Playwright + `@axe-core/playwright` verification across all modified pages.
2. **Cross-Page Consistency**:
   - Verify every authenticated page uses the exact same `shared-shell.js` sidebar/topbar, `workspace-design.css` tokens, button heights, input heights, and `<main>` landmark.
3. **Security & Privacy Integrity**:
   - Confirm no weakened `requireAuth()`, no `localStorage.jxa_role` privilege trust, no `DOMPurify` removal, no exposed tokens in `window` events, and no bypassed legal/consent/entitlement checks.
4. **Evidence-Based Reporting**:
   - Classify each page separately (`PASS`, `FAIL`, `PARTIAL`, `BLOCKED`, `NOT VERIFIED`) across: Visual quality, Design consistency, Screen utilization, Navigation, Functional integration, Responsiveness, Accessibility, and Browser verification.
   - Only cite file paths, test outputs, and screenshots actually observed in the current session.
