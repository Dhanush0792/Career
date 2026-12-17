# JobXApply production readiness

The [release candidate](JOBXAPPLY_RELEASE_CANDIDATE.md) records the subsequent production database handoff, immutable asset fix and current deployment sequence.

Review date 17 December 2026. This handover covers the current local working tree and separately identifies evidence from the deployed hosts. The budget remains ₹0. The existing working tree included marketing delivery changes and had moved from extension v0.2.15 to v0.2.16. All three current ZIPs have SHA-256 `97c48a03a34a5838eb312192148f5783b668e04689b32df38681e4f5ac757e94`. This review preserves those builds and uses v0.2.15 as historical release evidence.

## Release decisions

| Surface | Decision | Release evidence or gate |
| --- | --- | --- |
| Public free website | GO for continued operation of the current site | The static site can serve independently of the API. Verify the candidate on Netlify with its real response headers, CDN dependencies and public routes before promotion. |
| Authenticated production services | NO-GO for candidate promotion | Local PostgreSQL acceptance covers synthetic Google claims, account scoping and outage recovery. Hosted OAuth, effective PostgreSQL privileges, account deletion, pairing and production environment parity require owner verification. |
| Concurrent user workloads | NO-GO for a hosted capacity commitment | Local synthetic workloads measure a single warm process against loopback PostgreSQL. Render cold start, network latency, database plan and production data volume require separate evidence. |
| Public extension distribution | NO-GO | Validate a signed store build against the production API and signed identifier. Verify clean install, upgrade, reconnect, Supabase Google sign-in and portal review with disposable accounts. |
| Edge submission | NO-GO | Complete the listing, permission rationale, privacy declarations and signed-ID acceptance in Partner Center. |
| Live payments | NO-GO | Public checkout should stay disabled. Owner acceptance requires disclosure review, live dashboard configuration and a separately approved controlled purchase. |
| Live marketing delivery | NO-GO | Keep delivery disabled. Verify sender credentials, disclosures, pause/withdrawal, provider callbacks and a separately approved campaign. |

## Production-mode inventory and implemented corrections

| Area | Classification and resolution |
| --- | --- |
| Startup mode and dotenv | Development-only. The server previously loaded development dotenv files at startup even with externally supplied production mode, and the jobs route and authentication module could load dotenv again. Production and test processes now use their runtime environment. Unrecognized runtime modes and unsafe production settings stop startup before PostgreSQL or provider initialization. |
| CORS and extension IDs | Development-only localhost and legacy extension handling stays available in development. Production accepts the canonical deployed website and explicitly configured HTTPS origins, and the same exact Chromium IDs govern CORS and device routes. The validator rejects malformed origins and IDs. Signed store IDs remain an external dependency. |
| Auth bootstrap, seeded accounts, admin impersonation | Development-only. Production startup rejects activation of these controls and the runtime accepts Google-authenticated Supabase users. Existing legacy password endpoints return 410. Admin privilege remains bound to verified configured emails. Keep Supabase Google as the only enabled provider and check OAuth redirects in the hosted project. |
| PostgreSQL transport | Production reliability. TLS certificate and hostname validation are enforced. Connection-string TLS selectors and host overrides are rejected because node-postgres can replace the configured TLS options. A supplied CA must parse as a PEM certificate. [node-postgres SSL configuration](https://node-postgres.com/features/ssl) |
| JSON and in-memory state | Development JSON fixtures remain usable. The production API fails closed when the database is unavailable and rejects local file writes. Health, plans, legal metadata and thin public static content can be served without private state. Rate buckets, SSE connections, marketing drain state and telemetry batching intentionally have process-local operational state. Critical durable revocation, pairing, rate limits, entitlement and delivery state use PostgreSQL. |
| Profile reads and writes | Production defect. The `userdata.profile` TEXT column was returned as a string on PostgreSQL reads. Correctly decoding it restores synced data and revision checks. Conditional profile writes update last-sync in the same SQL statement. Authenticated saves skip the previous full-user scan. Existing profile fields and expected-version semantics are preserved. |
| API capacity and failure behavior | Hot-path API request counts are now written in a bounded single-flight batch at five-second intervals. Aggregate counts may lose the in-flight batch on a crash. Body byte limits return 413 and preserve UTF-8 across chunks. Production 500 bodies omit internal error text. Queue entries cancel on disconnect, SSE slots are bounded, readiness avoids CMS/telemetry, and shutdown drains the listener, worker and pool with a 25-second deadline. |
| Jobs search | Production returns a disclosed unavailable state if Adzuna cannot serve real results. Its optional provider call has a deadline and bounded response body. Local fixture jobs and the workspace preview remain intentional. No paid provider was added. |
| Checkout, Razorpay fixtures and commercial state | Intentional safety gate. Test-mode credentials and payments remain separated by environment. Partial credentials and public checkout paired with test-mode credentials are rejected at production startup. The HTTP server blocks in-process mock gateway injection in production. Server catalog, webhook signatures, idempotency, entitlements, refunds and receipts retain their existing implementations. |
| Transactional email | External dependency. Production requires a sender when Resend credentials are set, keeps missing delivery unconfigured, and treats an unconfirmed provider response as such. Calls have a deadline and logs omit provider response bodies, address details and raw errors. |
| Marketing dry run and live delivery | Intentional fixture and approval gate. Delivery is disabled unless explicitly configured. Production startup validates the selected provider and scheduler prerequisites. Concurrent tick calls share a single in-process run. Verified callbacks and unsubscribe/consent remain reachable during CMS maintenance. Resend callbacks verify raw signed body bytes. Gmail is provider-pinned and acceptance stays unconfirmed. |
| Analytics and demo surfaces | Local storage analytics consent, GPC and DNT, curated demo form and sample placeholders remain visible where the product intentionally previews behavior. Backend marketing attribution distinguishes payment environments. The workload runner uses an isolated environment, with public checkout and outbound email disabled. |
| Netlify and build assets | Site is static and Edge publication routes fall back to committed HTML. Shared JS/CSS filenames are reused across releases. Candidate cache headers revalidate assets after five minutes. Previously cached immutable assets may still need URL version bumps or a verified cache invalidation during rollout. |
| Mobile and accessibility | Hidden desktop navigation and intrinsic grid widths caused horizontal scrolling. Scoped mobile sizing, labels for pricing and workspace account controls, dashboard tooltip visibility and contrast corrections address the observed regressions. Account name and address display use text nodes in the workspace menu. |
| Test archives, seeds and debug output | `tests/`, local scripts, the legacy demo/archive trees and synthetic records are outside the Netlify publish directory and release ZIP allowlist. Public database backup is disabled. Public status and health expose limited status. Admin health and redacted exports require server-verified access. Existing provider and browser fixture stubs remain in test harnesses. |

## Environment matrix

Hosted runtime settings were not readable from this workspace. The current local dotenv file was inventoried by key name only. It contains `PORT`, `JWT_SECRET`, `STATE_FILE`, `ADMIN_EMAILS`, `TRUST_PROXY`, `ALLOWED_EXTENSION_IDS` and Razorpay key fields. These entries do not establish the current hosted environment, key modes or secret validity. Audit presence and mode in the owner dashboards without copying values into the handover.

| Scope and key | Candidate setting and verification |
| --- | --- |
| Render `NODE_ENV`, `PORT` | Set `NODE_ENV=production` explicitly and use the Render-assigned port. Use Node.js 22 LTS or a currently supported later release compatible with the backend. |
| Render `DATABASE_URL` | Required owner secret. Use the approved Supabase connection endpoint with verified TLS. Remove URI-level TLS/host selectors. Confirm actual database role, pooler mode and connection budget. |
| Render `DB_SSL_CA_CERT`, `PGSSLROOTCERT`, `DB_SSL_REJECT_UNAUTHORIZED`, `NODE_TLS_REJECT_UNAUTHORIZED` | Optional provider CA from PEM or file. Preserve verification. No verify-off flags. |
| Render `JWT_SECRET`, `SUPABASE_JWT_SECRET` | Required backend secrets, at least 32 characters without surrounding whitespace. Provision independent stable values appropriate to their issuer. Retain the secrets safely across restarts. |
| Render `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Confirm canonical project origin matches browser OAuth and issuer. Deployment can serve ordinary requests without the service-role key. Full account deletion requires it. Keep the key backend-only, and verify deletion/retry on a disposable hosted identity. |
| Render `ADMIN_EMAILS` | Configure the verified administrator allowlist. Verify access and denial under distinct disposable identities. |
| Render `ALLOWED_ORIGINS`, `ALLOWED_EXTENSION_IDS`, `ALLOWED_EXTENSION_ID` | Website origin `https://jobxapply.netlify.app` is included. Allow only intended extra HTTPS origins. Supply exact signed Chromium IDs as a comma-separated list. Singular ID support is a development compatibility path. |
| Render `EXTENSION_PAIRING_KEY` | Backend-only 32-byte hex key for encrypted pairing codes. Required for extension pairing to function. Rotating it invalidates pending sealed codes. Device credentials use stored hashes. |
| Render `TRUST_PROXY` | Default off. Enable only after confirming trusted ingress and the effective client IP derivation at Render. Compare normal anonymous and authenticated budgets before advertising capacity. |
| Render `INITIAL_SETUP_TOKEN`, `SEED_DEFAULT_USERS`, `ALLOW_LOCALHOST_CORS`, `ENABLE_ADMIN_IMPERSONATION` | Unset or disabled in production. |
| Render `JOBXAPPLY_DATA_DIR`, `STATE_FILE`, `TEST_DATABASE_URL` | Development and disposable fixture paths. Keep production persistence on PostgreSQL. Never aim a test variable at live data. |
| Render `ENFORCE_LEGAL_ACCEPTANCE`, `REQUIRE_PG_FOR_PAYMENTS`, `REQUIRE_EXTERNAL_AUTH_DELETION` | Production independently enforces the applicable requirements. These flags support stricter development and test behavior. |
| Render `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | Optional for free release. When configured, use a complete same-mode credential set. Keep test and live credentials in their respective environments. Secrets stay in Render. |
| Render `ENABLE_PUBLIC_CHECKOUT`, `TEST_CHECKOUT_EMAILS`, `LIVE_CHECKOUT_EMAILS` | Keep public checkout false. Keep allowlists empty for free-only operation. Set an approved verified account only for a separately authorized controlled verification. |
| Render `RESEND_API_KEY`, `EMAIL_FROM`, `SUPPORT_EMAIL` | Optional transactional provider and verified sender. Confirm contact and receipt delivery and 4xx/5xx outcomes using approved test recipients. Budget and ownership of DNS remain external. |
| Render `MARKETING_LIVE_ENABLED`, `MARKETING_EMAIL_PROVIDER`, `MARKETING_PUBLIC_API_ORIGIN`, `MARKETING_UNSUBSCRIBE_SECRET`, `MARKETING_SENDER_DISCLOSURE` | Keep `MARKETING_LIVE_ENABLED=0`. Select the approved provider only for activation. Set the exact public backend origin, independent strong unsubscribe secret and confirmed sender disclosure. |
| Render `MARKETING_RESEND_API_KEY`, `MARKETING_EMAIL_FROM`, `MARKETING_RESEND_WEBHOOK_SECRET` | For Resend promotional delivery only. Separate key and verified sender from transactional Resend and register signed delivery, bounce and complaint webhook events. |
| Render `MARKETING_GMAIL_CLIENT_ID`, `MARKETING_GMAIL_CLIENT_SECRET`, `MARKETING_GMAIL_REFRESH_TOKEN` | For the existing Gmail pilot only. Use the approved mailbox and `gmail.send` authorization. Keep refresh and client secrets backend-only. No automated delivered or bounce inference from API acceptance. |
| Render or scheduler `MARKETING_DRY_RUN_WORKER`, `MARKETING_SCHEDULER_SECRET` | Default worker off. Enable an approved scheduling mechanism with a separate random bearer secret of at least 32 characters for `POST /api/marketing/tick`. A process-local timer depends on a warm Render instance. |
| Render `TURNSTILE_SECRET_KEY` and frontend site key | Optional feedback bot check. Enable only when the matching frontend site key and allowed origins are configured and verified together. |
| Render `ADZUNA_APP_ID`, `ADZUNA_APP_KEY` | Optional. Leave unset where a real job feed has no approved ₹0 configuration. |
| Render `LEGAL_OPERATOR_NAME`, `LEGAL_ADDRESS`, `LEGAL_SUPPORT_PHONE`, `LEGAL_GRIEVANCE_NAME`, `LEGAL_GOVERNING_CITY` | Owner-confirmed public disclosure requirements. Do not insert unverified personal data. |
| Render `LEGAL_BUSINESS_STRUCTURE`, `LEGAL_SUPPORT_HOURS`, `LEGAL_GRIEVANCE_EMAIL`, `LEGAL_GST_STATUS` | Optional owner-confirmed overrides. Keep disclosed values consistent with site and checkout terms. |
| Netlify, frontend and extension | Publish `frontend/`. Public Supabase URL and anon credential, backend URL, Turnstile site key and IndexNow verification file are public configuration. No database, auth signing, service-role, gateway, email or scheduler secret belongs in Netlify assets or the extension. |

## Database migration and integrity procedure

The existing two `03` files are independent siblings. Identify migrations by full filename in evidence and follow the explicit order below. Do not adopt a runner that stores only the numeric prefix. All release SQL lives in the repository and must be applied by the owner during a separately approved operation.

| Order | File | Dependency |
| --- | --- | --- |
| 1 | [01_enable_rls.sql](../backend/migrations/01_enable_rls.sql) | Existing core schema, including `public.users`, and the correct runtime role assumptions. |
| 2 | [02_extension_pairing_sessions.sql](../backend/migrations/02_extension_pairing_sessions.sql) | Core users foreign key, Supabase roles. |
| 3 | [03_extension_device_sessions.sql](../backend/migrations/03_extension_device_sessions.sql) | Core users foreign key and Supabase roles. |
| 4 | [03_marketing_dry_run.sql](../backend/migrations/03_marketing_dry_run.sql) | Supabase roles. Creates the paused workspace only on first insert. |
| 5 | [04_marketing_delivery.sql](../backend/migrations/04_marketing_delivery.sql) | Marketing workspace for the app workflow. Adds delivery ledger, contacts and reports. |
| 6 | [05_marketing_delivery_provider.sql](../backend/migrations/05_marketing_delivery_provider.sql) | Delivery ledger. Adds a provider discriminator, preserves existing records as Resend and adds the due-work index. |

Preflight on a private restored clone and confirm a usable result before starting a hosted maintenance window. Confirm provider backup/export availability under the existing plan. Use `pg_dump --format=custom --file=<private-backup-file> <secured-connection>` with an approved local credential mechanism and verify `pg_restore --list`. Rehearse restore into a new disposable database. Keep backups out of the workspace and record only schema and sanitized row counts in reports. Hosted runtime currently performs core schema initialization at startup, so validate the exact existing role and grants on the clone before changing privileges or deployment order. Preserve existing ownership and distinguish core initialization rights from service request DML.

```sql
SELECT current_database(), current_user, current_setting('server_version_num');
SELECT ssl, version FROM pg_stat_ssl WHERE pid = pg_backend_pid();
SELECT to_regclass('public.users'), to_regclass('public.userdata'),
       to_regclass('public.payment_orders');
SELECT rolname, rolbypassrls FROM pg_roles
WHERE rolname IN ('anon', 'authenticated', 'service_role', current_user);
SELECT table_name, column_name, data_type
FROM information_schema.columns
WHERE table_schema = 'public' AND
      (table_name, column_name) IN (('users','id'), ('userdata','profile'),
                                   ('userdata','applications'), ('marketing_deliveries','provider'));
```

Stop if core objects or required roles are absent, downtime or recovery is unapproved, or the clone check finds unexpected grants. For the existing 26-table Supabase baseline with migration 01 already applied, use the checked-in [read-only preflight](../backend/migrations/production-release/preflight.sql), [single-transaction release bundle](../backend/migrations/production-release/apply.sql) and [read-only postflight](../backend/migrations/production-release/postflight.sql). The bundle contains ordered migrations 02–05 including both 03 files and should be applied once as a unit in the SQL Editor. Compare current user counts before and after. For a separately approved source-file rollout on a clone, use `ON_ERROR_STOP=1` and preserve the transaction boundaries in each file. Confirm row counts for profiles, trackers, payments and existing marketing rows. Check enabled RLS, effective client-role and column grants, sequence privileges, constraints and indexes. The runtime role needs its intended privileges and data access, including sequence usage where a sequence is actually used. A role may hold table privileges and still see zero rows under RLS.

```sql
SELECT c.relname, c.relrowsecurity,
       has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE') AS anon_table_access,
       has_table_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,DELETE') AS browser_table_access,
       has_any_column_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,REFERENCES') AS anon_column_access,
       has_any_column_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,REFERENCES') AS browser_column_access,
       has_table_privilege(current_user,c.oid,'SELECT') AS runtime_read
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relkind IN ('r','p') ORDER BY c.relname;

SELECT c.relname,
       has_sequence_privilege('anon',c.oid,'USAGE,SELECT,UPDATE') AS anon_access,
       has_sequence_privilege('authenticated',c.oid,'USAGE,SELECT,UPDATE') AS browser_access,
       has_sequence_privilege(current_user,c.oid,'USAGE') AS runtime_usage
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relkind = 'S' ORDER BY c.relname;

SELECT conrelid::regclass AS relation, contype, conname, pg_get_constraintdef(oid)
FROM pg_constraint
WHERE connamespace = 'public'::regnamespace AND
      conrelid::regclass::text ~ '(^|\.)(extension_|marketing_|userdata|payment_)'
ORDER BY 1, 2, 3;

SELECT tablename, indexname, indexdef FROM pg_indexes
WHERE schemaname = 'public' AND tablename ~ '^(extension_|marketing_|userdata|payment_)'
ORDER BY tablename, indexname;
```

After migration, use two synthetic Google identities to verify profile revisions, tracker revisions, device pairing/renewal and removal, consent and account deletion. Assert the second identity sees only its own records. Confirm runtime connections use certificate verification and that migration and service connections fit the provider budget. The application opens up to 10 database connections per server process. Reserve headroom for rolling overlap, provider sessions, migration, scheduler and other workers. Hosted effective grants, quota and backup retention remain owner checks.

## Deployment and hosted acceptance

1. Record the candidate revision and ZIP digest after owner-approved version control. Keep Razorpay public checkout false and marketing live delivery off. Stage the runtime environment without exposing values in logs. Verify trusted ingress, Google provider, OAuth redirect allowlists and verified admin mailboxes.
2. Rehearse backup restore and migrations on an isolated clone. After approval, execute the supplied SQL order and run the postflight checks before promoting the dependent backend.
3. Deploy the backend first. Use `/health` or `/readyz` for readiness, and `/livez` for listener liveness. Verify Node version, Google-only auth, legal acceptance, cross-account isolation, tools, admin and preview behavior with the release settings.
4. Deploy Netlify, verify static route responses and production CSP, confirm updated assets are actually loaded by an older browser cache and a clean session, and exercise one real Chrome or Edge OAuth redirect round trip. Exercise an intentional backend outage against a staging/static copy so local tools and public pages can be checked safely.
5. Obtain the signed Edge ID and standing permission justification. Allowlist the approved ID on Render and test fresh install, update, pairing, device renewal, offline/reconnect, account and persona isolation, conflicting revisions, encrypted vault, PDF attachment and user-reviewed autofill on approved portals. Use `docs/JOBXAPPLY_EDGE_SUBMISSION_CHECKLIST.md` for the listing. [Microsoft Edge publication requirements](https://learn.microsoft.com/en-us/microsoft-edge/extensions/publish/publish-extension)
6. Free release acceptance requires working public pages and forms, current disclosures, a Google test account, clean cross-account tests, a verified supported signed extension network path where offered, and clear disabled-state behavior for absent integrations. Live commerce and marketing remain separately approved.

### Controlled live payment procedure

Confirm the approved operator disclosures, legal acceptance, receipt requirements, refund policy and Razorpay account activation. Configure the isolated live credential set and event subscriptions for the exact HTTPS webhook route. Leave `ENABLE_PUBLIC_CHECKOUT=false`, temporarily enter one verified approved email in `LIVE_CHECKOUT_EMAILS`, and verify a second user and guest cannot open checkout. For a separately approved real test, use the actual listed ₹199 30-day purchase through the server-owned catalog. There is no alternate verification price in the code. Verify a single paid order, capture signature, webhook replay, receipt, entitlement dates, failed/abandoned flow, then an owner-authorized refund and entitlement correction if appropriate. Remove the controlled allowlist entry and retain redacted evidence. Enabling public checkout requires explicit approval after successful verification. [Razorpay Test and Live modes](https://razorpay.com/docs/payments/dashboard/test-live-modes)

### Controlled marketing procedure

For Resend, verify sender DNS and approved sender identity, independent transactional and promotional credentials, unsubscribe URL and delivery/bounce/complaint webhook in the provider dashboard. Require consent, frozen approved audience and intentional schedule. Rehearse pause, cancellation, suppression, ambiguous send reconciliation and scheduled retry while live delivery stays disabled. For the existing Gmail path, verify the authorized mailbox and scope, manual reconciliation and the lack of confirmed-delivery reporting from Gmail acceptance. Run the scheduler from an approved runtime using `node scripts/run-marketing-tick.mjs` or the existing in-process worker. Keep live delivery disabled until the sender, disclosures, cadence and campaign each have approval. [Resend verified domains](https://resend.com/docs/dashboard/domains/introduction)

## Route acceptance

Edge smoke loaded all 62 local HTML files at 1366×768, 1440×900, 1920×1080 and 390×844 with controlled anonymous, member and admin fixtures. The final sweep found no missing local assets, uncaught page errors or page-level horizontal overflow. The fixture supplied API state and blocked external resources. The six sampled mobile routes reported no serious or critical Axe violations. Representative mobile pricing, guide and desktop dashboard screenshots were inspected. Independent API and PostgreSQL suites are identified below. Hosted font/CDN delivery, actual Google login, mobile assistive technology and every page's real loading/error behavior remain PARTIAL. The strict CSP Edge suite passed on 28 routes and interactive handlers.

| Route | Local evidence | Remaining acceptance |
| --- | --- | --- |
| `/`, `/index.html`, `/features.html`, `/pricing.html` | PARTIAL. Page smoke, link and canonical checks, public-page publish/rollback and mocked checkout UI. Targeted Axe on home and pricing. | Candidate Netlify header, real links/providers and current published CMS content. |
| `/about.html`, `/how-it-works.html`, `/tools.html`, `/portals.html` | PARTIAL. Browser smoke and canonical checks. | Verify installation links and actual approvals for supported portals. |
| `/contact.html` | PARTIAL. Browser and feedback API paths. | Controlled hosted feedback and transactional notifications with matching bot configuration where used. |
| `/privacy-terms.html` | PARTIAL. Route and API legal configuration. Production-mode fixture saves current acceptance. | Owner-approved disclosure completeness and public rendering. |
| `/auth.html`, `/auth-callback.html`, `/onboarding.html` | PARTIAL. Local guards, onboarding shell and checkout branch, synthetic Google-only backend claims, rejected legacy password and non-Google claims. | Real Supabase Google redirect, callback, refresh and acceptance on both browsers. |
| `/dashboard.html` | PARTIAL. Member-scoped rendering and Axe. Authentication and profile/tracker persistence exercised separately. | Real dashboard data, metrics accuracy and stale/offline views with two accounts. |
| `/profile-setup.html` | PARTIAL. Browser shell and Axe, PostgreSQL create/save/read/version-conflict/restart checks. | Browser import with real PDF/DOCX CDN scripts, full legacy/hosted round trip and account deletion with Supabase. |
| `/resume-builder.html`, `/resume-builder-info.html` | PARTIAL. Browser shell, backend previews and PDF header, extension PDF fixture. | Hosted browser rendering and full approved template/text comparison. |
| `/cover-letter.html`, `/cover-letter-info.html` | PARTIAL. Browser edit/preview, zoom and LaTeX export at four widths. Browser fixtures verified draft reopen/deduplication and conflict status. Backend preview and LaTeX passed. | Confirm hosted CDN and a real user's permitted draft write/restore and export. |
| `/ats-checker.html` | PARTIAL. Browser valid/invalid JD and scanned PDF rejection, Axe, synthetic backend scan, marketing browser event and standalone ATS assessment. | Hosted PDF/DOCX extraction and role-specific diagnostic accuracy on candidate. |
| `/tracker.html`, `/tracker-info.html` | PARTIAL. Browser shell, mixed authenticated tracker writes/reads, restart and isolation check. | Hosted table/Kanban, CSV, loading/empty and extension handoff with revisions. |
| `/salary-calculator.html` | PARTIAL. Public browser and CSP smoke. | Check representative inputs and calculator results in hosted canary. |
| `/gov-resizer.html` | PARTIAL. Browser encoded 320×240 JPEG fixture and mobile interaction at 360/390/414 px. | Check current portal presets and signature/photo results against official requirements before relying on them. |
| `/gov-ibps-po.html`, `/gov-ssc-cgl.html` | PARTIAL. Public browser and navigation smoke. | Current official application dates and document specs are external facts and were not re-certified. |
| `/autofill-lab.html`, `/autofill-lab-info.html` | PARTIAL. Visitor guard and seeded member shell. Extension autofill checked on a controlled form. | Live portal maps and manual-review behavior in supported hosted paths. |
| `/extension-landing.html`, `/extension-setup.html` | PARTIAL. Browser shells and ZIP integrity, loopback device issue/redeem and verified Edge renewal. | Signed identifier, production pairing key and exact hosted ZIP delivery. |
| `/jobs.html`, `/apply-sandbox.html` | PARTIAL. Member jobs preview and sandbox legacy redirect to jobs. | Real job feed is optional and unconfigured feeds disclose unavailability. |
| `/blog.html`, `/blog-ats-friendly-resume.html`, `/blog-reduce-repetitive-applications.html`, `/blog-safe-autofill-review.html`, `/resume-importance.html` | PARTIAL. Static browser routes, canonical metadata and internal publication links. | Live indexed parity and external outbound links. |
| `/roadmap-data-scientist.html`, `/roadmap-software-engineer.html` | PARTIAL. Browser route and distribution checks. | Live metadata and external links. |
| `/settings.html` | PARTIAL. Browser shell, mocked consent and withdrawal, checkout gating, local revocation and durable rate limit. | Hosted export/delete, Google session revocation and provider flows. |
| `/maintenance.html`, `/404.html`, `/reset-password.html`, ownership verification file | PARTIAL. Local files render and disabled password API returns 410. | Actual Netlify 404 response and maintenance recovery. |
| `/admin/login.html`, `/admin/index.html`, `/admin/users.html`, `/admin/system.html`, `/admin/payments.html` | PARTIAL. Local page smoke, real API admin authorization, denial, system metrics and synthetic payment fixtures. | Authorized hosted access, role changes and durable audit evidence. |
| `/admin/acquisition.html`, `/admin/content.html`, `/admin/portal-maps.html`, `/admin/feedback.html` | PARTIAL. Local rendering, test analytics/acquisition, CMS publication and feedback suites. | Hosted reports, environment filters, signed extension map consumption and delivery. |
| `/admin/communications.html` | PARTIAL. Local browser and Axe, PostgreSQL approval/consent/suppression/retry, disabled live delivery and mocked provider responses. | Verified sender/scheduler and approved hosted canary. |
| `/admin/access.html`, `/admin/audit-logs.html`, `/admin/analytics.html`, `/admin/cms.html`, `/admin/extension.html`, `/admin/legal.html`, `/admin/reports.html`, `/admin/seo.html`, `/admin/tools.html` | PASS for local compatibility redirects to the respective current admin destination. | Hosted acceptance of the destination screens. |
| Extension popup, side panel, profile and content/worker workflows | PARTIAL. Exact ZIP Edge tests for isolation, offline, late sync, vault retention, manual form review and controlled attachments. Local PostgreSQL covered renew/replay, revocation, origin binding and scope. | Real signed package, store installation/upgrade and approved portal checks. Legacy build inputs for the current review were unavailable for an independent upgrade rerun. |

## Measured workload and verification

Run `node tests/production-workload.cjs` with Node.js 22, PostgreSQL 16 tools on PATH and OpenSSL for the throwaway certificate. It starts a disposable loopback cluster, a static fixture server and an API in production mode. Synthetic users use TLS and explicitly scoped local signing material. Requests include static pages, profile reads/writes, ATS, resume and cover preview, tracker reads/writes, extension device sync and one authenticated paused marketing tick per stage. PDF and full cover generation run separately. Each user pauses 250 ms between progressive-stage requests and 750 ms during the one-minute soak. Once a fixture nears its real preview limit it uses a public page request in place of the preview. The test stops escalation above 1% unexpected responses, any timeout, p95 over 1.5 seconds, RSS at or above 500 MB or event-loop p99 at or above 250 ms.

| Local stage | Sample interval | Requests | RPS | p50 ms | p95 ms | p99 ms | DB probe p95 ms | Peak DB sessions | RSS MB | Event-loop p99 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 VU | 3.0 s | 12 | 4.1 | 10.3 | 51.2 | 51.2 | 9.6 | 5 | 75 | 59 |
| 5 VU | 3.1 s | 54 | 17.6 | 8.5 | 105.1 | 121.2 | 7.7 | 9 | 65 | 57 |
| 10 VU | 3.0 s | 111 | 36.5 | 11.0 | 30.8 | 90.9 | 7.7 | 11 | 67 | 42 |
| 25 VU | 3.1 s | 276 | 89.8 | 15.2 | 78.0 | 98.7 | 17.0 | 11 | 71 | 39 |
| 50 VU | 3.1 s | 504 | 162.9 | 46.1 | 90.9 | 119.9 | 33.6 | 11 | 79 | 39 |
| 100 VU | 3.1 s | 977 | 319.5 | 28.8 | 134.2 | 159.0 | 82.7 | 11 | 80 | 38 |
| 50 VU sustained sample | 60.5 s | 3,902 | 64.5 | 8.8 | 51.7 | 77.9 | 7.5 | 11 | 96 | 54 |

The stages returned 5,836 HTTP 200 responses with zero timeouts and unexpected status codes. A separate 121-request burst received three expected 429 responses while a different account continued to read. The production metric recorded 6,796 ms and 4,750 ms of backend process CPU in successive 30-second samples that span setup and load. The workload verified duplicate revision rejection, profile and tracker retention through restart, separate user results and denied admin access. The PG outage suite separately confirmed honest 503 responses and automatic recovery without restarting the API. The Windows process restart fixture tests persistence. A hosted canary still needs to exercise the deploy platform's graceful shutdown signal.

The highest tested short stage was 100 VU. The highest sustained sample was 50 VU for one minute at about 64.5 requests/second. The first observed contention signal was the database pool reaching its connection ceiling with rising query and HTTP latency at 100 VU. An earlier run showed a p95 of 398.4 ms at the same concurrency, illustrating local timing variability. The PostgreSQL count includes the sampler connection. The SQL metric is elapsed time for a `pg_stat_activity` probe. It does not characterize query-specific execution or hosted network latency. Fixture documents and database history were small. Live email, payments, heavy concurrent exports, cold start and production network delays were excluded. A multi-minute or hosted capacity estimate remains unverified.

| Verification | Result |
| --- | --- |
| `node extension/test-verifier.js` and `node backend/test-suite.js` | PASS, 104 extension and 80 backend checks. The package-script wrapper initially exited early in the Windows sandbox. Direct commands completed. |
| `node backend/payment-test-suite.js` | PASS, 43 fixture checks including signature, entitlements, partial/full refund, duplicate events and test/live isolation. |
| `node tests/pg-resilience-migration-test.js` | PASS, verified TLS, legacy baseline migration, RLS, durable revocation and critical limiter across restart, outage and recovery. |
| `node tests/database-release-consolidation.cjs` | PASS, source migrations and transaction bundle reapplied twice. 26 to 35 public tables, existing fixture accounts preserved, effective table/column/sequence privilege checks and rollback on guard failure. |
| `node tests/marketing-postgres.cjs` with `JXA_COMBINED_DEVICE_HTTP=1` | PASS, disposable database, Gmail provider pinning, 20-of-21 claim cap, deletion suppression and native Edge device read/renewal. |
| `node tests/marketing-dry-run.cjs`, `node tests/marketing-closure.cjs`, `node tests/marketing-attribution.cjs`, `node tests/marketing-gmail.cjs` | PASS, controlled provider responses and consent workflows. |
| `node tests/checkout-browser.cjs`, `node tests/marketing-browser.cjs`, `node tests/csp-browser-verification.cjs` | PASS, mocked checkout and consent, mobile JPEG/analytics and strict CSP on 28 Edge routes. |
| `node tests/workspace-tools-edge.cjs`, `node tests/cover-letter-browser.cjs` | PASS after resolving browser fixture CDN retrieval and the stale ATS title assertion. Includes workspace ATS scan, admin outage/retry/authorization, CMS publish and rollback, cover editing, LaTeX export and draft persistence/conflict UI. |
| `python tests/extension-release-artifacts.py`, `node tests/extension-device-edge.cjs`, `node tests/extension-sync-integrity-edge.cjs`, `node tests/extension-autofill-edge.cjs` | PASS against exact v0.2.16 ZIP or its extracted contents. No build was produced by this review. |
| `node tests/search-distribution.mjs` and `node tests/public-page-publishing.mjs` | PASS, 25 canonical routes, metadata/links, publication and static rollback. |
| Focused ATS assessment, resume layout, cover-letter content, feedback, acquisition and legal suites | PASS. Resume layout covered 128 fixtures. Feedback covered 11 cases, acquisition 24 and legal 33. |
| `node scripts/secret-scan.js` | PASS, zero unexpected findings across scanned workspace content, Git history and backend ZIPs. Ignored local dotenv and unsupported binary formats remain outside scanner coverage. The frontend ZIP was independently hash-matched to the backend ZIPs. |
| Read-only hosted GETs | Netlify home and pricing HTTP 200. Render health and status HTTP 200. Render checkout status without credentials HTTP 401. These checks establish endpoint reachability only. [Netlify homepage](https://jobxapply.netlify.app/) [Render health](https://jobxapply-backend.onrender.com/health) |

## Monitoring, operating limits and rollback

- Inspect Render logs for `startup_configuration_rejected`, readiness probe failures, `service_metrics`, `marketing_worker_failure`, transactional email rejection, webhook failure and shutdown completion. The 30-second samples include aggregate status, latency, CPU, RSS, event-loop delay, workspace queue and pool occupancy. Paths containing account IDs, query strings and provider response bodies are excluded from these aggregates.
- Correlate sustained readiness failures, 5xx, 429, high pool waiters and increasing event-loop lag. Compare with DB connection and query latency in Supabase. Use private admin health and communications status for operational triage. On a provider failure, preserve ledger state and avoid retrying ambiguous deliveries.
- One process has a 10-connection pool, 20 active requests in the bounded workspace queue, 250 queued positions and a 15-second queue deadline. Request headers have a 10-second deadline, request bodies a 20-second deadline, and production PostgreSQL statements a 15-second limit. One SSE client process allows 250 streams total and five per account. Global request limits are 120/minute per resolved bucket. Route, entitlement and durable rate limits may be lower. These are configuration bounds. They do not predict a production user count.
- If the service uses Render Free, budget for scale-to-zero after inactivity and a cold start that Render describes as around one minute. A warm loopback benchmark can't measure this or establish scheduler timing on a sleeping instance. [Render free service behavior](https://render.com/docs/free)
- On a rollout incident, keep public checkout false and pause marketing first. Record deployment revision and redacted error counts. Roll back Netlify and Render to their last known-good releases and restore only owner-approved runtime values. Leave additive tables and commercial records in place. Avoid dropping tables to compensate for application rollback. Restore to a private clone first if data recovery is required. Reconcile captured orders and existing deliveries once service returns.
