# Finding Closure Matrix (`F-01` – `F-32`)

| ID | Area | Severity | Status | Key Verification / Files Modified |
|---|---|---|---|---|
| F-01 | Extension origin & `externally_connectable` / `content.js` origin checks | Critical | Closed | `extension/manifest.json`, `extension/shared.js`, `extension/content.js`, `extension/background.js`, `scripts/package-extension.js`; verified in Chromium CDP & rebuilt ZIPs |
| F-02 | CORS origin reflection & `*` fallback | High | Closed | `backend/sync-server.js` (`sendJson`, `/api/events`, `/api/admin/database/backup`) |
| F-03 | Suspended user enforcement in PG queries & login/SSE | High | Closed | `backend/db.js`, `backend/auth-handler.js`, `backend/sync-server.js`; verified in PG16 (`pg-integration-test.js`) |
| F-04 | PG pool bounds & fail-closed persistence | High | Closed | `backend/db.js` (`max: 10`, `idleTimeoutMillis: 30000`, `connectionTimeoutMillis: 5000`) |
| F-05 | Quota / cross-user operation release authorization | High | Closed | `backend/db.js` (`releaseUsageOperation`, `finalizeUsageOperation`); verified in PG16 (returns 403) |
| F-06 | Open redirect in `auth.html` & `auth-callback.html` | High | Closed | `frontend/auth.html`, `frontend/auth-callback.html`; verified `javascript:` blocked in Chromium CDP |
| F-07 | `getPortalPassword()` & sensitive field autofill | High | Closed | `extension/shared.js`, `extension/content.js` (`isSensitiveOrBlockedInput`) |
| F-08 | Client-side `localStorage.jxa_role` admin trust & `admin/index.html` bypass | High | Closed | `frontend/shared-shell.js` (`!isInAdmin && publicPages.includes(page)`, JWT role check), `frontend/public-nav.js`; verified in Chromium CDP |
| F-09 | Logout leaves Supabase `sb-*-auth-token` active | High | Closed | `frontend/shared-shell.js`, `frontend/public-nav.js`; verified in Chromium CDP |
| F-10 | Admin & settings `innerHTML` XSS + `pdf.js` CVE-2024-4367 | High | Closed | `frontend/admin/portal-maps.html`, `frontend/settings.html`, `frontend/ats-checker.html`, `frontend/profile-setup.html` (`isEvalSupported: false`) |
| F-11 | `window` CustomEvent secret/profile bridges | High | Closed | `extension/content.js`, `extension/background.js` (`onMessageExternal` + `isExtensionPageSender`), `frontend/shared-shell.js`, `frontend/dashboard.html` |
| F-12 | `JWT_SECRET` ephemeral fallback in production | High | Closed | `backend/auth-handler.js` (throws in `NODE_ENV=production` if unset) |
| F-13 | Untrusted `user_metadata.email_confirmed` claim | Medium | Closed | `backend/sync-server.js` (`getRequestUser`) |
| F-14 | Admin impersonation scope & admin-on-admin impersonation | Medium | Closed | `backend/sync-server.js` (`/api/admin/users/:id/impersonate` blocks admins, forces `role: "user"`, 15m TTL) |
| F-15 | Cookie `Secure` attribute & passcode admin exclusion | Medium | Closed | `backend/auth-handler.js`, `backend/sync-server.js` |
| F-16 | Quota / rate-limit enforcement | Medium | Closed | `backend/db.js`, `backend/adversarial-security-suite.js` |
| F-17 | Unbounded in-memory rate-limit/tracker Maps | Medium | Closed | `backend/sync-server.js` (`MAP_MAX_SIZE = 10000`, `boundedMapSet`) |
| F-18 | `X-Forwarded-For` IP parsing | Medium | Closed | `backend/sync-server.js` (`getClientIp` syntax & `TRUST_PROXY` guard) |
| F-19 | Admin `/tier` vs `subscription_entitlements` desync | Medium | Closed | `backend/sync-server.js` (`/api/admin/users/:id/tier`) |
| F-20 | Feedback screenshot magic-byte validation | Medium | Closed | `backend/sync-server.js` (`/api/feedback` PNG/JPEG/WebP header check) |
| F-21 | Extension UI `innerHTML` XSS sinks | Medium | Closed | `extension/content.js`, `extension/popup.js`, `extension/sidepanel.js` |
| F-22 | Prototype lookup on `templates[templateId]` | Medium | Closed | `backend/sync-server.js` (`Object.hasOwn`) |
| F-23 | Filename sanitization on feedback screenshots | Medium | Closed | `backend/sync-server.js` |
| F-24 | `email-service.js` returning `ok: true` when unconfigured | Medium | Closed | `backend/email-service.js` (returns `{ ok: false, skipped: true, disabled: true, provider: "disabled" }`) |
| F-25 | Extension `syncToWebTab` substring URL matching | Low | Closed | `extension/background.js` (`isAuthorizedAppOriginUrl`) |
| F-26 | `pg-integration-test.js` FK & status coverage | Low | Closed | `backend/pg-integration-test.js` (11/11 passing on PG16) |
| F-27 | `/api/status` user count & error string exposure | Low | Closed | `backend/sync-server.js` (removed `users` & `pgInitError` from public `/api/status`) |
| F-28 | Per-user / global rate limits | Low | Closed | `backend/sync-server.js`, verified by `adversarial-security-suite.js` |
| F-29 | Secret scan & dependency audit | Low | Closed | `scripts/secret-scan.js` (0 secrets), `npm audit` (0 vulnerabilities) |
| F-30 | Receipt email escaping | Low | Closed | `backend/email-service.js` (`escapeHtml`) |
| F-31 | Privacy policy encryption claim alignment | Low | Closed | `frontend/privacy-terms.html` |
| F-32 | Stale extension ZIP artifacts | Low | Closed | `scripts/package-extension.js` rebuilt all 3 ZIPs (`b35866d2dca179c34473c929c3656d9d4cda0ac7d5358192e9d8a9d5062c5f45`) |
