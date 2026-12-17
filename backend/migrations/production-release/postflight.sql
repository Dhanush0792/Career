-- Read only. Expect 35 tables, all nine release tables and all gap arrays empty.
-- Compare user_count with preflight. No user identifiers are returned.
BEGIN READ ONLY;
SET LOCAL statement_timeout = '30s';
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
       ) ORDER BY 1) AS postgres_runtime_access_gaps;
SELECT is_nullable, column_default
FROM information_schema.columns
WHERE table_schema='public' AND table_name='marketing_deliveries' AND column_name='provider';
SELECT pg_get_constraintdef(oid) AS provider_constraint FROM pg_constraint
WHERE conrelid='public.marketing_deliveries'::regclass AND conname='marketing_deliveries_provider_check';
SELECT indexname FROM pg_indexes WHERE schemaname='public' AND indexname='marketing_provider_due';
SELECT count(*)::int AS workspace_row_count, bool_and((state->>'paused')::boolean) AS paused
FROM public.marketing_workspace;
COMMIT;

