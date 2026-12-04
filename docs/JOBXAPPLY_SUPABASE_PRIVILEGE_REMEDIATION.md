# JobXApply — Production Supabase Database Privilege Remediation

**Date:** 2026-11-27  
**Target:** Production Supabase PostgreSQL (`public` schema)  
**Policy:** Zero production mutations executed by agent; exact SQL provided for owner review and execution.

---

## 1. Confirmed Production Findings (Owner Read-Only SQL Output)

- **Total public application tables:** 15 (all 15 have Row Level Security enabled; 0 RLS policies exist).
- **11 tables** have **no** effective `SELECT`, `INSERT`, `UPDATE`, or `DELETE` privileges for `anon` or `authenticated`.
- **4 tables** retain excessive privileges for **both** `anon` and `authenticated` (`SELECT`, `INSERT`, `UPDATE`, `DELETE`, `TRUNCATE`, `REFERENCES`, `TRIGGER`):
  - `public.users`
  - `public.userdata`
  - `public.reports`
  - `public.telemetry`

---

## 2. Root Cause

1. **Supabase `public` Schema Default Privileges:** Supabase's default configuration grants `ALL` on newly created `public` tables to `anon` and `authenticated` (`ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated`).
2. **Incomplete `REVOKE` List in `backend/db.js`:** In `initializeDatabase(p)`, `REVOKE ALL ON ... FROM anon, authenticated;` explicitly listed the 11 newer payment/quota/feedback tables (`payment_orders`, `payments`, `webhook_events`, `subscription_entitlements`, `refunds`, `usage_counters`, `usage_operations`, `payment_receipts`, `admin_audit_logs`, `analytics_events`, `feedbacks`), **omitting the 4 original tables** (`users`, `userdata`, `reports`, `telemetry`).

---

## 3. Actual Database Access Architecture & 4. Direct Client Access Dependencies

Repository-wide inspection (`Select-String` across `frontend/`, `extension/`, and `backend/`) confirms:
- **Zero direct Supabase Data API usage:** There are **0** `.from(...)`, `.rpc(...)`, `/rest/v1/`, or Realtime table subscriptions anywhere in `frontend/`, `extension/`, or `backend/`.
- **Supabase is used strictly for Authentication:**
  - `frontend/auth.html` & `frontend/auth-callback.html`: `supabase.auth.signInWithOAuth(...)`, `onAuthStateChange(...)`, `getSession()`.
  - `frontend/shared-shell.js` & `frontend/public-nav.js`: `refreshSession()`, `getSession()`, `signOut()`.
  - `backend/sync-server.js`: verifies user JWTs (`SUPABASE_JWT_SECRET` / `/auth/v1/user`) and deletes Auth identities on account deletion (`SUPABASE_SERVICE_ROLE_KEY` -> `/auth/v1/admin/users/:id`).
- **All application data access is backend-only:** `backend/db.js` connects via `pg.Pool` (`DATABASE_URL`) as the privileged PostgreSQL role (`postgres` / `postgres.<project-ref>`), which owns the tables and bypasses RLS/PostgREST `anon`/`authenticated` grants.

---

## 5. Risk Assessment for Each Affected Table

| Table | Risk | Impact if Exposed via PostgREST `anon`/`authenticated` |
|---|---|---|
| `public.users` | **CRITICAL** | Exposes user IDs, emails, roles, tiers, `passcode_hash`, and `password_hash`; allows unauthenticated modification/deletion if RLS is absent or misconfigured (currently mitigated only by RLS-enabled + 0 policies, but `TRUNCATE`/`REFERENCES`/`TRIGGER` and table grants remain dangerous defense-in-depth gaps). |
| `public.userdata` | **CRITICAL** | Contains candidate `profile` JSON (PII, phone, address, work history) and `applications` tracker data. |
| `public.reports` | **HIGH** | Contains user-submitted broken-portal reports and admin triage status. |
| `public.telemetry` | **MEDIUM** | Contains platform usage counters (`metric_key`, `metric_value`); `anon` `UPDATE`/`TRUNCATE` could tamper with or wipe metrics. |

---

## 6. Exact Proposed Production SQL

Run in **Supabase Dashboard → SQL Editor** (does **not** touch `auth`, `storage`, or `extensions` schemas):

```sql
BEGIN;

-- 1. Revoke excessive privileges on the 4 affected application tables
REVOKE ALL ON TABLE
  public.users,
  public.userdata,
  public.reports,
  public.telemetry
FROM anon, authenticated, PUBLIC;

-- 2. Defense-in-depth: ensure all other application tables in public also have 0 anon/authenticated grants
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'payment_orders', 'payments', 'webhook_events', 'subscription_entitlements',
    'refunds', 'usage_counters', 'usage_operations', 'payment_receipts',
    'admin_audit_logs', 'analytics_events', 'feedbacks',
    'user_legal_acceptances', 'deleted_user_tombstones',
    'platform_config', 'platform_config_revisions',
    'portal_configs', 'portal_config_revisions',
    'security_events', 'email_attempts'
  ]
  LOOP
    IF to_regclass('public.' || tbl) IS NOT NULL THEN
      EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon, authenticated, PUBLIC', tbl);
    END IF;
  END LOOP;
END $$;

-- 3. Prevent future tables/sequences/functions created by postgres in public from inheriting anon/authenticated grants
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON TABLES FROM anon, authenticated, PUBLIC;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON SEQUENCES FROM anon, authenticated, PUBLIC;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON FUNCTIONS FROM anon, authenticated, PUBLIC;

COMMIT;
```

---

## 7. Exact Rollback SQL

Only if an unforeseen client dependency ever required restoring the prior privileges on those 4 tables:

```sql
BEGIN;

GRANT SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
  ON TABLE public.users, public.userdata, public.reports, public.telemetry
  TO anon, authenticated;

COMMIT;
```

---

## 8. Local Migration Corrections

Updated `backend/db.js` (`initializeDatabase`, lines 497-513) so every server startup / schema migration executes `REVOKE ALL ON TABLE ... FROM anon, authenticated, PUBLIC` across **all 23 application tables** (including `users`, `userdata`, `reports`, `telemetry`) in its own `try/catch` block separate from `ENABLE ROW LEVEL SECURITY`.

---

## 9. Isolated PostgreSQL Verification Results

Verified in an isolated local PostgreSQL 16 cluster (`127.0.0.1:5433/jobxapply_test`) with synthetic `anon` and `authenticated` roles:
- **Pre-remediation reproduction:** `anon` `SELECT` on `public.users` succeeded (`true`) after simulating `GRANT ALL`.
- **Post-remediation denial checks:** **40 / 40** operations (`SELECT`, `INSERT`, `UPDATE`, `DELETE`, `TRUNCATE` × `4` tables × `2` roles) failed with PostgreSQL error **`42501 permission denied`**.
- **Authorized backend role:** `postgres` `SELECT` on `public.users` succeeded, `backend/pg-integration-test.js` passed **11 / 11** (`exit 0`), and `backend/pg-legal-integration-test.js` passed **11 / 11** (`exit 0`).

---

## 10. Potential Functionality Affected

**None.** Because neither the frontend nor the extension calls Supabase PostgREST (`.from()` / `.rpc()` / `/rest/v1/`), Google OAuth (`auth.html`, `auth-callback.html`), user profile sync, extension pairing, reports, telemetry, admin operations, entitlements, and Razorpay payments are completely unaffected.

---

## 11. Owner Execution Instructions

1. Open **Supabase Dashboard → SQL Editor** for the production project (`fbyjrfrejgzcpqtdwudu`).
2. Paste and execute the **Section 6** SQL script.
3. Immediately run the **Section 12** read-only verification queries.
4. Confirm in Render logs / live site that Google Sign-In and `GET /api/profile` continue returning `200 OK`.

---

## 12. Post-Remediation Read-Only Verification Queries

```sql
-- Expect 0 rows for anon, authenticated, PUBLIC on all public application tables
SELECT grantee, table_name, privilege_type
FROM information_schema.role_table_grants
WHERE table_schema = 'public'
  AND grantee IN ('anon', 'authenticated', 'PUBLIC')
ORDER BY table_name, grantee, privilege_type;

-- Confirm effective privileges are FALSE for both roles on the 4 previously affected tables
SELECT
  t.tablename,
  has_table_privilege('anon', 'public.' || t.tablename, 'SELECT') AS anon_select,
  has_table_privilege('anon', 'public.' || t.tablename, 'INSERT') AS anon_insert,
  has_table_privilege('authenticated', 'public.' || t.tablename, 'SELECT') AS auth_select,
  has_table_privilege('authenticated', 'public.' || t.tablename, 'INSERT') AS auth_insert
FROM pg_tables t
WHERE t.schemaname = 'public'
ORDER BY t.tablename;
```

---

## 13. Final Release Gate

- **Production Supabase Privilege Status:** **OPEN (Pending Owner SQL Execution)** — local `db.js` migration is fixed and PG 16 verified (`40/40` denied), but production remains unmutated until the owner executes Section 6.
- **Public Free Beta / Paid Launch:** **NO-GO** until Section 12 returns **0 rows** for `anon`/`authenticated`/`PUBLIC` on `public.users`, `public.userdata`, `public.reports`, and `public.telemetry`.
