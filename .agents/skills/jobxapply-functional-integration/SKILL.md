---
name: jobxapply-functional-integration
description: Preserves JobXApply authentication, Supabase OAuth, PostgreSQL sync, canonical profile mapping, extension pairing, resume/ATS/cover-letter engines, and Razorpay/entitlement flows during UI reconstruction.
---

# JobXApply Functional Integration

Never break, duplicate, or weaken existing backend or client-side business logic while reconstructing the UI.

## Protected Systems & Contracts

1. **Auth & Redirects (`shared-shell.js`)**:
   - `requireAuth()`, `triggerSilentTokenRefresh()`, `ensureFreshAuthToken()`, `logout()`, `triggerSessionLogout()`.
   - Preserve public vs. protected page whitelists, `auth-callback.html` routing (`dashboard.html` vs `onboarding.html` vs `profile-setup.html`), and admin role checks from signed JWT claims.
2. **Canonical Profile & Sync (`shared-shell.js` + `profile-setup.html`)**:
   - Preserve `loadProfile()`, `saveProfile()`, `setActiveProfile()`, `createNewProfile()`, `deleteProfile()`, `calcCompleteness()`, zero-knowledge AES-GCM passcode encryption/decryption, and IndexedDB document vault (`openDocsDB()`).
   - Preserve all canonical field IDs (`#f-fullName`, `#f-email`, etc.) and `assets/js/parsing/*` hooks.
3. **Extension Communication**:
   - Preserve `sendToJobXApplyExtension()` via `chrome.runtime.sendMessage` (`externally_connectable`); never dispatch raw tokens on `window`.
4. **Application Tracker, Resume Studio, ATS Checker, Cover Letter, Billing**:
   - Preserve `loadApplications()`, `syncApplications()`, `pullApplicationsFromServer()`, `addApplication()`, `updateApplicationStatus()`, `deleteApplication()`.
   - Preserve `assets/js/resume-engine.js`, `assets/js/resume-studio.js`, `assets/js/parsing/ats-matcher.js`, and Razorpay checkout/entitlement checks.
   - Never hardcode fake data or bypass entitlement/legal gates.
