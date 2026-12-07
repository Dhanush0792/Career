# Project context

JobXApply is MissionHouse's career and job application productivity platform. The owner supplied the brand and ₹0 budget. The local checkout is `D:\Projects\CareerBridge`, on `main` at `28dd983` during setup, with origin `Dhanush0792/Career`. The configured hosts are [Netlify frontend](https://jobxapply.netlify.app/) and [Render backend](https://jobxapply-backend.onrender.com/). Production parity requires runtime evidence.

The intended flow is Career Profile → extension setup → job context detection → resume compatibility → resume and cover letter preparation → supported-field autofill → user review and manual submission → dashboard tracking. Preserve accurate candidate information and distinguish saved, prepared, autofilled and applied records.

| Area | Local authority |
| --- | --- |
| Static HTML/CSS/JS | [netlify.toml](../../netlify.toml) publishes `frontend/`. Workspace shell, local cache and authenticated sync are in [shared-shell.js](../../frontend/shared-shell.js). |
| Backend | [sync-server.js](../../backend/sync-server.js) dispatches HTTP routes. [db.js](../../backend/db.js) initializes PostgreSQL tables. Services cover auth, acquisition, payments, entitlements, email, legal and jobs. |
| Persistence | Supabase PostgreSQL in production via `DATABASE_URL`. See [database sources](../../database), [RLS SQL](../../backend/migrations/01_enable_rls.sql) and the [migration and rollback runbook](../JOBXAPPLY_DATABASE_MIGRATION_AND_ROLLBACK.md). Keep legacy profile records compatible with the [canonical field registry](../../database/canonical-field-registry.json). |
| Authentication | Supabase Google OAuth via `auth.html` and `auth-callback.html`. The backend gates production startup on database, Supabase JWT and extension allowlist inputs. Check hosted OAuth publication, allowed redirect URLs and account lifecycle with a test account. |
| Extension | [extension/manifest.json](../../extension/manifest.json) is MV3. `background.js`, `sidepanel.js`, `content.js` and `shared.js` handle pairing, workflow and data. The demo and archived project trees are historical. |
| Commercial | [plan-catalog.js](../../backend/plan-catalog.js), [entitlement-service.js](../../backend/entitlement-service.js), [payment-service.js](../../backend/payment-service.js). Razorpay test/live environment separation and server-owned entitlement checks are required. |

Use root package scripts for local entry points and the backend package for server dependencies. Review test fixtures and environment requirements before running suites. The root README describes the earlier CareerBridge/CareerHub prototype, including JSON persistence and Firefox setup. Use active code and the [production runbook](../JOBXAPPLY_PRODUCTION_DEPLOYMENT_RUNBOOK.md) for current requirements. The [architecture audit](../security_audit_2026_11/SYSTEM_ARCHITECTURE_AND_THREAT_MODEL.md) and implementation reports provide historical context.
