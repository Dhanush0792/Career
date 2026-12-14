-- ==============================================================================
-- Migration: Idempotent Security Tables, Row Level Security & Privilege Lock
-- Target: Supabase / PostgreSQL 16 (Backward-compatible across rollbacks)
-- ==============================================================================

-- 1. Non-destructively ensure new security persistence tables & indexes exist
CREATE TABLE IF NOT EXISTS revoked_tokens (
  token_hash VARCHAR(64) PRIMARY KEY,
  expires_at BIGINT NOT NULL,
  revoked_at BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_revoked_tokens_exp ON revoked_tokens (expires_at);

CREATE TABLE IF NOT EXISTS security_rate_limits (
  bucket_key VARCHAR(255) PRIMARY KEY,
  hits INT NOT NULL DEFAULT 1,
  window_reset_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sec_rate_limits_reset ON security_rate_limits (window_reset_at);

-- 2. Enable Row Level Security on all 26 application tables
ALTER TABLE IF EXISTS users ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS userdata ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS telemetry ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS payment_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS subscription_entitlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS refunds ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS usage_counters ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS usage_operations ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS payment_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS admin_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS analytics_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS feedbacks ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS user_legal_acceptances ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS deleted_user_tombstones ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS platform_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS platform_config_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS portal_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS portal_config_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS security_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS email_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS user_acquisition ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS revoked_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS security_rate_limits ENABLE ROW LEVEL SECURITY;

-- 3. Revoke PUBLIC privileges across all 26 existing tables dynamically so idempotency holds cleanly
DO $$
DECLARE
  t TEXT;
  all_tables TEXT[] := ARRAY[
    'users', 'userdata', 'reports', 'telemetry',
    'payment_orders', 'payments', 'webhook_events', 'subscription_entitlements',
    'refunds', 'usage_counters', 'usage_operations', 'payment_receipts',
    'admin_audit_logs', 'analytics_events', 'feedbacks',
    'user_legal_acceptances', 'deleted_user_tombstones',
    'platform_config', 'platform_config_revisions',
    'portal_configs', 'portal_config_revisions',
    'security_events', 'email_attempts', 'user_acquisition',
    'revoked_tokens', 'security_rate_limits'
  ];
BEGIN
  FOREACH t IN ARRAY all_tables LOOP
    IF to_regclass('public.' || quote_ident(t)) IS NOT NULL THEN
      EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC', t);
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon', t);
      END IF;
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        EXECUTE format('REVOKE ALL ON TABLE public.%I FROM authenticated', t);
      END IF;
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
        EXECUTE format('GRANT ALL ON TABLE public.%I TO service_role', t);
      END IF;
    END IF;
  END LOOP;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM authenticated;
  END IF;
  REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC;
END $$;

-- 4. Least-privilege policy hygiene: drop permissive legacy RLS policies (backend owns all access)
DROP POLICY IF EXISTS "Users can only read own profile" ON users;
DROP POLICY IF EXISTS "Users can only update own profile" ON users;
DROP POLICY IF EXISTS "Users can only access own userdata" ON userdata;
DROP POLICY IF EXISTS "Users can insert reports" ON reports;
DROP POLICY IF EXISTS "Telemetry public hits" ON telemetry;
