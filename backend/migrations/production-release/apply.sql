-- SQL Editor: run the entire file as postgres in a single request, after backup and approval.
-- Fresh expected application baseline: 26 tables. Full rerun: 35 tables.
-- Partial rollouts or privilege drift fail closed. This script does not activate any service.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
SET LOCAL search_path = pg_catalog, public;
DO $release_lock$
BEGIN
  IF NOT pg_try_advisory_xact_lock(18763140, 205) THEN
    RAISE EXCEPTION 'Another JobXApply release transaction is running';
  END IF;
END;
$release_lock$;

DO $release_check$
DECLARE
  audit record;
BEGIN
  SELECT * INTO audit FROM (
    WITH expected_baseline AS (
      SELECT unnest(ARRAY['users', 'userdata', 'reports', 'telemetry', 'payment_orders', 'payments', 'webhook_events', 'subscription_entitlements', 'refunds', 'usage_counters', 'usage_operations', 'payment_receipts', 'admin_audit_logs', 'analytics_events', 'feedbacks', 'user_legal_acceptances', 'deleted_user_tombstones', 'platform_config', 'platform_config_revisions', 'portal_configs', 'portal_config_revisions', 'security_events', 'email_attempts', 'user_acquisition', 'revoked_tokens', 'security_rate_limits']) AS name
    ), expected_release AS (
      SELECT unnest(ARRAY['extension_pairing_sessions', 'extension_device_sessions', 'extension_device_renewal_history', 'extension_revoked_google_sessions', 'marketing_workspace', 'marketing_contacts', 'marketing_templates', 'marketing_deliveries', 'marketing_reports']) AS name
    ), relations AS (
      SELECT c.oid,c.relname,c.relkind,c.relrowsecurity,c.relforcerowsecurity,c.relowner
      FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='public' AND c.relkind IN ('r','p','S')
    ), tables AS (
      SELECT * FROM relations WHERE relkind IN ('r','p')
    ), api_roles AS (
      SELECT oid,rolname,rolsuper,rolbypassrls FROM pg_roles WHERE rolname IN ('anon','authenticated')
    ), runtime AS (
      SELECT oid,rolsuper,rolbypassrls FROM pg_roles WHERE rolname='postgres'
    ), privilege_violations AS (
      SELECT format('%s:%s:%s', a.rolname,r.relname,v.kind) AS violation
      FROM api_roles a CROSS JOIN relations r
      CROSS JOIN LATERAL (
        VALUES
          ('table', CASE WHEN r.relkind IN ('r','p') THEN
            has_table_privilege(a.oid,r.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER' ||
              CASE WHEN current_setting('server_version_num')::integer >= 170000 THEN ',MAINTAIN' ELSE '' END) ELSE false END),
          ('column', CASE WHEN r.relkind IN ('r','p') THEN
            has_any_column_privilege(a.oid,r.oid,'SELECT,INSERT,UPDATE,REFERENCES') ELSE false END),
          ('sequence', CASE WHEN r.relkind='S' THEN
            has_sequence_privilege(a.oid,r.oid,'USAGE,SELECT,UPDATE') ELSE false END)
      ) AS v(kind,granted)
      WHERE v.granted
    )
    SELECT current_user AS executing_role,
           (SELECT count(*)::int FROM tables) AS public_table_count,
           (SELECT count(*)::int FROM public.users) AS user_count,
           (SELECT count(*)::int FROM api_roles) AS ordinary_api_role_count,
           ARRAY(SELECT rolname::text FROM api_roles WHERE rolsuper OR rolbypassrls ORDER BY 1) AS privileged_api_roles,
           ARRAY(SELECT name FROM expected_baseline EXCEPT SELECT relname::text FROM tables ORDER BY 1) AS missing_baseline_tables,
           ARRAY(SELECT relname::text FROM tables
                 WHERE relname NOT IN (SELECT name FROM expected_baseline UNION ALL SELECT name FROM expected_release)
                 ORDER BY 1) AS unexpected_tables,
           ARRAY(SELECT relname::text FROM tables WHERE relname IN (SELECT name FROM expected_release) ORDER BY 1) AS present_release_tables,
           ARRAY(SELECT relname::text FROM tables WHERE NOT relrowsecurity ORDER BY 1) AS tables_without_rls,
           ARRAY(SELECT violation FROM privilege_violations ORDER BY 1) AS api_privilege_violations,
           ARRAY(SELECT t.relname::text FROM tables t WHERE NOT EXISTS (
             SELECT 1 FROM runtime r WHERE
               has_table_privilege(r.oid,t.oid,'SELECT') AND has_table_privilege(r.oid,t.oid,'INSERT')
               AND has_table_privilege(r.oid,t.oid,'UPDATE') AND has_table_privilege(r.oid,t.oid,'DELETE')
               AND (r.rolsuper OR r.rolbypassrls OR (NOT t.relforcerowsecurity AND pg_has_role(r.oid,t.relowner,'USAGE')))
           ) ORDER BY 1) AS postgres_runtime_access_gaps
  ) AS snapshot;
  IF audit.executing_role <> 'postgres' OR audit.ordinary_api_role_count <> 2
     OR cardinality(audit.privileged_api_roles) <> 0
     OR cardinality(audit.missing_baseline_tables) <> 0
     OR cardinality(audit.unexpected_tables) <> 0
     OR cardinality(audit.tables_without_rls) <> 0
     OR cardinality(audit.api_privilege_violations) <> 0
     OR cardinality(audit.postgres_runtime_access_gaps) <> 0
     OR NOT ((audit.public_table_count=26 AND cardinality(audit.present_release_tables)=0)
            OR (audit.public_table_count=35 AND cardinality(audit.present_release_tables)=9)) THEN
    RAISE EXCEPTION 'JobXApply precondition failed. Run the read-only verification SQL and review any drift.';
  END IF;
END;
$release_check$;

-- BEGIN SOURCE 02_extension_pairing_sessions.sql
CREATE TABLE IF NOT EXISTS public.extension_pairing_sessions (
  account_id VARCHAR(255) PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL UNIQUE,
  sealed_session TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL
);
ALTER TABLE public.extension_pairing_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.extension_pairing_sessions FROM PUBLIC, anon, authenticated;
-- END SOURCE 02_extension_pairing_sessions.sql

-- BEGIN SOURCE 03_extension_device_sessions.sql
CREATE TABLE IF NOT EXISTS public.extension_device_sessions (
  id UUID PRIMARY KEY,
  account_id VARCHAR(255) NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  installation_id UUID NOT NULL,
  extension_origin TEXT NOT NULL,
  google_session_id UUID NOT NULL,
  issued_at_ms BIGINT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  access_hash CHAR(64) NOT NULL UNIQUE,
  access_expires_at TIMESTAMPTZ NOT NULL,
  renewal_hash CHAR(64) NOT NULL UNIQUE,
  revoked_at TIMESTAMPTZ,
  UNIQUE (account_id, installation_id, extension_origin)
);
CREATE INDEX IF NOT EXISTS extension_device_google_session
  ON public.extension_device_sessions (google_session_id);
CREATE TABLE IF NOT EXISTS public.extension_device_renewal_history (
  renewal_hash CHAR(64) PRIMARY KEY,
  session_id UUID NOT NULL REFERENCES public.extension_device_sessions(id) ON DELETE CASCADE
);
ALTER TABLE public.extension_device_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.extension_device_renewal_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.extension_device_sessions, public.extension_device_renewal_history FROM PUBLIC, anon, authenticated;
CREATE TABLE IF NOT EXISTS public.extension_revoked_google_sessions (
  account_id VARCHAR(255) NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  google_session_id UUID NOT NULL,
  revoked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (account_id, google_session_id)
);
ALTER TABLE public.extension_revoked_google_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.extension_revoked_google_sessions FROM PUBLIC, anon, authenticated;
-- END SOURCE 03_extension_device_sessions.sql

-- BEGIN SOURCE 03_marketing_dry_run.sql
CREATE TABLE IF NOT EXISTS public.marketing_workspace (
  id integer PRIMARY KEY CHECK (id = 1),
  state jsonb NOT NULL
);
ALTER TABLE public.marketing_workspace ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.marketing_workspace FROM PUBLIC, anon, authenticated;
INSERT INTO public.marketing_workspace (id, state)
VALUES (1, '{"paused":true,"campaigns":[],"recipients":[],"opportunities":[]}')
ON CONFLICT (id) DO NOTHING;
-- END SOURCE 03_marketing_dry_run.sql

-- BEGIN SOURCE 04_marketing_delivery.sql
CREATE TABLE IF NOT EXISTS public.marketing_contacts (
  id uuid PRIMARY KEY,
  email text UNIQUE,
  segment text NOT NULL,
  consent_version text NOT NULL,
  consent_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  suppressed_at timestamptz
);
ALTER TABLE public.marketing_contacts ALTER COLUMN email DROP NOT NULL;
CREATE TABLE IF NOT EXISTS public.marketing_templates (
  key text PRIMARY KEY,
  subject text NOT NULL,
  body text NOT NULL
);
CREATE TABLE IF NOT EXISTS public.marketing_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL,
  contact_id uuid NOT NULL REFERENCES public.marketing_contacts(id),
  step integer NOT NULL DEFAULT 0 CHECK (step IN (0,1)),
  subject text NOT NULL,
  body text NOT NULL,
  landing text NOT NULL,
  due_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN
    ('queued','sending','accepted','failed','unknown','suppressed','delivered','bounced','cancelled')),
  attempts integer NOT NULL DEFAULT 0,
  claimed_at timestamptz,
  provider_id text,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (campaign_id, contact_id, step)
);
CREATE INDEX IF NOT EXISTS marketing_due ON public.marketing_deliveries(due_at) WHERE status = 'queued';
CREATE UNIQUE INDEX IF NOT EXISTS marketing_provider_id ON public.marketing_deliveries(provider_id) WHERE provider_id IS NOT NULL;
CREATE TABLE IF NOT EXISTS public.marketing_reports (
  period text NOT NULL CHECK (period IN ('daily','weekly')),
  end_date date NOT NULL,
  counts jsonb NOT NULL,
  PRIMARY KEY (period,end_date)
);
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['marketing_contacts','marketing_templates','marketing_deliveries','marketing_reports']
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', t);
  END LOOP;
END $$;
-- END SOURCE 04_marketing_delivery.sql

-- BEGIN SOURCE 05_marketing_delivery_provider.sql
ALTER TABLE public.marketing_deliveries
  ADD COLUMN IF NOT EXISTS provider text NOT NULL DEFAULT 'resend' CHECK (provider IN ('resend','gmail'));
CREATE INDEX IF NOT EXISTS marketing_provider_due ON public.marketing_deliveries(provider,due_at)
  WHERE status='queued';
-- END SOURCE 05_marketing_delivery_provider.sql

DO $release_check$
DECLARE
  audit record;
BEGIN
  SELECT * INTO audit FROM (
    WITH expected_baseline AS (
      SELECT unnest(ARRAY['users', 'userdata', 'reports', 'telemetry', 'payment_orders', 'payments', 'webhook_events', 'subscription_entitlements', 'refunds', 'usage_counters', 'usage_operations', 'payment_receipts', 'admin_audit_logs', 'analytics_events', 'feedbacks', 'user_legal_acceptances', 'deleted_user_tombstones', 'platform_config', 'platform_config_revisions', 'portal_configs', 'portal_config_revisions', 'security_events', 'email_attempts', 'user_acquisition', 'revoked_tokens', 'security_rate_limits']) AS name
    ), expected_release AS (
      SELECT unnest(ARRAY['extension_pairing_sessions', 'extension_device_sessions', 'extension_device_renewal_history', 'extension_revoked_google_sessions', 'marketing_workspace', 'marketing_contacts', 'marketing_templates', 'marketing_deliveries', 'marketing_reports']) AS name
    ), relations AS (
      SELECT c.oid,c.relname,c.relkind,c.relrowsecurity,c.relforcerowsecurity,c.relowner
      FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='public' AND c.relkind IN ('r','p','S')
    ), tables AS (
      SELECT * FROM relations WHERE relkind IN ('r','p')
    ), api_roles AS (
      SELECT oid,rolname,rolsuper,rolbypassrls FROM pg_roles WHERE rolname IN ('anon','authenticated')
    ), runtime AS (
      SELECT oid,rolsuper,rolbypassrls FROM pg_roles WHERE rolname='postgres'
    ), privilege_violations AS (
      SELECT format('%s:%s:%s', a.rolname,r.relname,v.kind) AS violation
      FROM api_roles a CROSS JOIN relations r
      CROSS JOIN LATERAL (
        VALUES
          ('table', CASE WHEN r.relkind IN ('r','p') THEN
            has_table_privilege(a.oid,r.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER' ||
              CASE WHEN current_setting('server_version_num')::integer >= 170000 THEN ',MAINTAIN' ELSE '' END) ELSE false END),
          ('column', CASE WHEN r.relkind IN ('r','p') THEN
            has_any_column_privilege(a.oid,r.oid,'SELECT,INSERT,UPDATE,REFERENCES') ELSE false END),
          ('sequence', CASE WHEN r.relkind='S' THEN
            has_sequence_privilege(a.oid,r.oid,'USAGE,SELECT,UPDATE') ELSE false END)
      ) AS v(kind,granted)
      WHERE v.granted
    )
    SELECT current_user AS executing_role,
           (SELECT count(*)::int FROM tables) AS public_table_count,
           (SELECT count(*)::int FROM public.users) AS user_count,
           (SELECT count(*)::int FROM api_roles) AS ordinary_api_role_count,
           ARRAY(SELECT rolname::text FROM api_roles WHERE rolsuper OR rolbypassrls ORDER BY 1) AS privileged_api_roles,
           ARRAY(SELECT name FROM expected_baseline EXCEPT SELECT relname::text FROM tables ORDER BY 1) AS missing_baseline_tables,
           ARRAY(SELECT relname::text FROM tables
                 WHERE relname NOT IN (SELECT name FROM expected_baseline UNION ALL SELECT name FROM expected_release)
                 ORDER BY 1) AS unexpected_tables,
           ARRAY(SELECT relname::text FROM tables WHERE relname IN (SELECT name FROM expected_release) ORDER BY 1) AS present_release_tables,
           ARRAY(SELECT relname::text FROM tables WHERE NOT relrowsecurity ORDER BY 1) AS tables_without_rls,
           ARRAY(SELECT violation FROM privilege_violations ORDER BY 1) AS api_privilege_violations,
           ARRAY(SELECT t.relname::text FROM tables t WHERE NOT EXISTS (
             SELECT 1 FROM runtime r WHERE
               has_table_privilege(r.oid,t.oid,'SELECT') AND has_table_privilege(r.oid,t.oid,'INSERT')
               AND has_table_privilege(r.oid,t.oid,'UPDATE') AND has_table_privilege(r.oid,t.oid,'DELETE')
               AND (r.rolsuper OR r.rolbypassrls OR (NOT t.relforcerowsecurity AND pg_has_role(r.oid,t.relowner,'USAGE')))
           ) ORDER BY 1) AS postgres_runtime_access_gaps
  ) AS snapshot;
  IF audit.executing_role <> 'postgres' OR audit.ordinary_api_role_count <> 2
     OR cardinality(audit.privileged_api_roles) <> 0
     OR cardinality(audit.missing_baseline_tables) <> 0
     OR cardinality(audit.unexpected_tables) <> 0
     OR cardinality(audit.tables_without_rls) <> 0
     OR cardinality(audit.api_privilege_violations) <> 0
     OR cardinality(audit.postgres_runtime_access_gaps) <> 0
     OR audit.public_table_count<>35 OR cardinality(audit.present_release_tables)<>9 THEN
    RAISE EXCEPTION 'JobXApply postcondition failed. Run the read-only verification SQL and review any drift.';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM pg_attribute a
    JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum
    WHERE a.attrelid='public.marketing_deliveries'::regclass AND a.attname='provider'
      AND a.atttypid='text'::regtype AND a.attnotnull AND NOT a.attisdropped
      AND pg_get_expr(d.adbin,d.adrelid) = '''resend''::text'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid='public.marketing_deliveries'::regclass AND convalidated
      AND conname='marketing_deliveries_provider_check'
      AND pg_get_constraintdef(oid) = 'CHECK ((provider = ANY (ARRAY[''resend''::text, ''gmail''::text])))'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_index
    WHERE indexrelid=to_regclass('public.marketing_provider_due')
      AND indrelid='public.marketing_deliveries'::regclass AND indisvalid
  ) OR (SELECT count(*) FROM public.marketing_workspace WHERE id=1 AND jsonb_typeof(state->'paused')='boolean') <> 1 THEN
    RAISE EXCEPTION 'JobXApply provider or workspace postcondition failed. Review the deployed schema before retrying.';
  END IF;
END;
$release_check$;
COMMIT;

