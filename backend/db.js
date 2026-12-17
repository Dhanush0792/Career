const { createHash } = require("node:crypto");
const fs = require("fs");
const path = require("path");
const { Pool } = require("pg");
const { checkServerIdentity } = require("node:tls");
const acquisition = require("./acquisition");

const DATA_ROOT = process.env.JOBXAPPLY_DATA_DIR
  ? path.resolve(process.env.JOBXAPPLY_DATA_DIR)
  : path.join(__dirname, "..", "database");
const USERS_DIR = path.join(DATA_ROOT, "users");
const REPORTS_FILE = path.join(DATA_ROOT, "map-reports.json");
const USER_INDEX_FILE = path.join(DATA_ROOT, "user-registry.json");
const TELEMETRY_FILE = path.join(DATA_ROOT, "telemetry.json");
const FEEDBACKS_FILE = path.join(DATA_ROOT, "feedbacks.json");

// Ensure directories exist
if (process.env.NODE_ENV !== "production" && !fs.existsSync(USERS_DIR)) {
  fs.mkdirSync(USERS_DIR, { recursive: true });
}

// Supabase PostgreSQL Pool Initialization
let usePg = false;
let pgInitialized = false;
let pgInitError = null;
let pool = null;

async function initializeDatabase(p) {
  await p.query(`
    CREATE TABLE IF NOT EXISTS users (
      id VARCHAR(255) PRIMARY KEY,
      email VARCHAR(255) UNIQUE NOT NULL,
      name VARCHAR(255),
      password_hash VARCHAR(255),
      role VARCHAR(50) DEFAULT 'user',
      tier VARCHAR(50) DEFAULT 'free',
      created_at BIGINT,
      last_sync BIGINT,
      passcode_hash VARCHAR(255)
    )
  `);

  await p.query(`
    ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;
  `);

  await p.query(`
    ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_token_hash VARCHAR(255);
  `);
  await p.query(`
    ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_token_expiry BIGINT;
  `);
  await p.query(`
    ALTER TABLE users ADD COLUMN IF NOT EXISTS status VARCHAR(50) DEFAULT 'active';
  `);

  await p.query(`
    CREATE TABLE IF NOT EXISTS userdata (
      user_id VARCHAR(255) PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      profile TEXT,
      applications TEXT
    )
  `);

  await p.query(`
    CREATE TABLE IF NOT EXISTS reports (
      id VARCHAR(255) PRIMARY KEY,
      portal VARCHAR(255),
      field VARCHAR(255),
      selector_tried TEXT,
      reporter_email VARCHAR(255),
      submitted_at BIGINT,
      status VARCHAR(50) DEFAULT 'pending'
    )
  `);

  await p.query(`
    CREATE TABLE IF NOT EXISTS telemetry (
      metric_key VARCHAR(255) PRIMARY KEY,
      metric_value INT DEFAULT 0
    )
  `);

  // ── Durable Payment, Webhook, Entitlement & Refund Tables ──
  await p.query(`
    CREATE TABLE IF NOT EXISTS payment_orders (
      internal_order_id VARCHAR(128) PRIMARY KEY,
      user_id VARCHAR(255) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      razorpay_order_id VARCHAR(128) NOT NULL,
      plan_id VARCHAR(64) NOT NULL,
      expected_amount INT NOT NULL,
      currency VARCHAR(16) NOT NULL,
      duration_days INT NOT NULL,
      environment VARCHAR(16) NOT NULL,
      status VARCHAR(32) NOT NULL DEFAULT 'created',
      checkout_terms_version VARCHAR(64),
      checkout_accepted_at BIGINT,
      created_at BIGINT NOT NULL,
      updated_at BIGINT NOT NULL,
      UNIQUE (environment, razorpay_order_id)
    )
  `);
  await p.query(`ALTER TABLE payment_orders ADD COLUMN IF NOT EXISTS checkout_terms_version VARCHAR(64)`);
  await p.query(`ALTER TABLE payment_orders ADD COLUMN IF NOT EXISTS checkout_accepted_at BIGINT`);
  await p.query(`CREATE INDEX IF NOT EXISTS idx_payment_orders_user ON payment_orders (user_id, created_at DESC)`);

  await p.query(`
    CREATE TABLE IF NOT EXISTS payments (
      internal_payment_id VARCHAR(128) PRIMARY KEY,
      internal_order_id VARCHAR(128) REFERENCES payment_orders(internal_order_id) ON DELETE SET NULL,
      user_id VARCHAR(255) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      razorpay_order_id VARCHAR(128) NOT NULL,
      razorpay_payment_id VARCHAR(128) NOT NULL,
      amount INT NOT NULL,
      currency VARCHAR(16) NOT NULL,
      payment_status VARCHAR(32) NOT NULL,
      capture_status VARCHAR(32) NOT NULL,
      method VARCHAR(64),
      environment VARCHAR(16) NOT NULL,
      verified_at BIGINT,
      entitlement_status VARCHAR(32) NOT NULL DEFAULT 'pending',
      created_at BIGINT NOT NULL,
      updated_at BIGINT NOT NULL,
      UNIQUE (environment, razorpay_payment_id)
    )
  `);
  await p.query(`CREATE INDEX IF NOT EXISTS idx_payments_user ON payments (user_id, created_at DESC)`);
  await p.query(`CREATE INDEX IF NOT EXISTS idx_payments_order ON payments (environment, razorpay_order_id)`);

  await p.query(`
    CREATE TABLE IF NOT EXISTS webhook_events (
      id VARCHAR(128) PRIMARY KEY,
      event_id VARCHAR(128) NOT NULL,
      event_type VARCHAR(128) NOT NULL,
      environment VARCHAR(16) NOT NULL,
      processing_status VARCHAR(32) NOT NULL DEFAULT 'received',
      attempts INT NOT NULL DEFAULT 1,
      received_at BIGINT NOT NULL,
      processed_at BIGINT,
      error_message TEXT,
      UNIQUE (environment, event_id)
    )
  `);

  await p.query(`
    CREATE TABLE IF NOT EXISTS subscription_entitlements (
      user_id VARCHAR(255) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      plan_id VARCHAR(64) NOT NULL DEFAULT 'free',
      status VARCHAR(32) NOT NULL DEFAULT 'inactive',
      started_at BIGINT,
      expires_at BIGINT,
      source_payment_id VARCHAR(128),
      environment VARCHAR(16) NOT NULL DEFAULT 'live',
      created_at BIGINT NOT NULL,
      updated_at BIGINT NOT NULL,
      PRIMARY KEY (user_id, environment)
    )
  `);

  // Safe non-destructive migration: upgrade legacy single-column PK (user_id) -> composite PK (user_id, environment)
  try {
    await p.query(`
      DO $$
      DECLARE
        pk_name TEXT;
        pk_cols INT;
      BEGIN
        SELECT c.conname, array_length(c.conkey, 1)
          INTO pk_name, pk_cols
          FROM pg_constraint c
          JOIN pg_class t ON c.conrelid = t.oid
         WHERE t.relname = 'subscription_entitlements' AND c.contype = 'p'
         LIMIT 1;
        IF pk_name IS NOT NULL AND pk_cols = 1 THEN
          EXECUTE format('ALTER TABLE subscription_entitlements DROP CONSTRAINT %I', pk_name);
          EXECUTE 'ALTER TABLE subscription_entitlements ADD PRIMARY KEY (user_id, environment)';
        END IF;
      END $$;
    `);
  } catch (e) {
    // Non-fatal if already migrated
  }

  await p.query(`
    CREATE TABLE IF NOT EXISTS refunds (
      internal_refund_id VARCHAR(128) PRIMARY KEY,
      razorpay_refund_id VARCHAR(128) NOT NULL,
      razorpay_payment_id VARCHAR(128) NOT NULL,
      user_id VARCHAR(255) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      amount INT NOT NULL,
      currency VARCHAR(16) NOT NULL,
      refund_status VARCHAR(32) NOT NULL,
      environment VARCHAR(16) NOT NULL,
      processed_at BIGINT,
      created_at BIGINT NOT NULL,
      UNIQUE (environment, razorpay_refund_id)
    )
  `);
  await p.query(`CREATE INDEX IF NOT EXISTS idx_refunds_payment ON refunds (environment, razorpay_payment_id)`);

  await p.query(`
    CREATE TABLE IF NOT EXISTS usage_counters (
      user_id VARCHAR(255) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      period_key VARCHAR(16) NOT NULL,
      metric_key VARCHAR(64) NOT NULL,
      environment VARCHAR(16) NOT NULL DEFAULT 'live',
      used_count INT NOT NULL DEFAULT 0,
      reserved_count INT NOT NULL DEFAULT 0,
      updated_at BIGINT NOT NULL,
      PRIMARY KEY (user_id, period_key, metric_key, environment)
    )
  `);
  try {
    await p.query(`ALTER TABLE usage_counters ADD COLUMN IF NOT EXISTS environment VARCHAR(16) NOT NULL DEFAULT 'live'`);
    await p.query(`
      DO $$
      BEGIN
        IF EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE conrelid = 'usage_counters'::regclass AND contype = 'p'
          AND pg_get_constraintdef(oid) NOT LIKE '%environment%'
        ) THEN
          ALTER TABLE usage_counters DROP CONSTRAINT usage_counters_pkey;
          ALTER TABLE usage_counters ADD PRIMARY KEY (user_id, period_key, metric_key, environment);
        END IF;
      END $$;
    `);
  } catch (e) {}

  await p.query(`
    CREATE TABLE IF NOT EXISTS usage_operations (
      operation_id VARCHAR(128) PRIMARY KEY,
      user_id VARCHAR(255) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      period_key VARCHAR(16) NOT NULL,
      metric_key VARCHAR(64) NOT NULL,
      environment VARCHAR(16) NOT NULL DEFAULT 'live',
      status VARCHAR(32) NOT NULL,
      metadata JSONB DEFAULT '{}'::jsonb,
      expires_at BIGINT NOT NULL,
      created_at BIGINT NOT NULL,
      updated_at BIGINT NOT NULL
    )
  `);
  try {
    await p.query(`ALTER TABLE usage_operations ADD COLUMN IF NOT EXISTS environment VARCHAR(16) NOT NULL DEFAULT 'live'`);
  } catch (e) {}
  await p.query(`CREATE INDEX IF NOT EXISTS idx_usage_ops_user ON usage_operations (user_id, period_key, environment, status)`);

  await p.query(`
    CREATE TABLE IF NOT EXISTS payment_receipts (
      receipt_id VARCHAR(128) PRIMARY KEY,
      user_id VARCHAR(255) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      razorpay_payment_id VARCHAR(128) NOT NULL,
      razorpay_order_id VARCHAR(128) NOT NULL,
      environment VARCHAR(16) NOT NULL,
      plan_id VARCHAR(32) NOT NULL,
      plan_name VARCHAR(64) NOT NULL,
      amount INT NOT NULL,
      currency VARCHAR(16) NOT NULL,
      customer_name VARCHAR(255),
      customer_email VARCHAR(255),
      payment_method VARCHAR(64),
      validity_start BIGINT NOT NULL,
      validity_end BIGINT NOT NULL,
      snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
      animation_seen_at BIGINT,
      created_at BIGINT NOT NULL,
      UNIQUE (environment, razorpay_payment_id)
    )
  `);
  await p.query(`CREATE INDEX IF NOT EXISTS idx_receipts_user ON payment_receipts (user_id, created_at DESC)`);

  await p.query(`
    CREATE TABLE IF NOT EXISTS admin_audit_logs (
      id VARCHAR(64) PRIMARY KEY,
      admin_user_id VARCHAR(255) NOT NULL,
      admin_email VARCHAR(255),
      action VARCHAR(128) NOT NULL,
      target_user_id VARCHAR(255),
      environment VARCHAR(16),
      reason TEXT,
      metadata JSONB DEFAULT '{}'::jsonb,
      created_at BIGINT NOT NULL
    )
  `);
  await p.query(`CREATE INDEX IF NOT EXISTS idx_admin_audit_created ON admin_audit_logs (created_at DESC)`);

  await p.query(`
    CREATE TABLE IF NOT EXISTS analytics_events (
      id VARCHAR(64) PRIMARY KEY,
      event_name VARCHAR(64) NOT NULL,
      user_id VARCHAR(255),
      environment VARCHAR(16),
      source VARCHAR(64),
      metadata JSONB DEFAULT '{}'::jsonb,
      created_at BIGINT NOT NULL
    )
  `);
  await p.query(`CREATE INDEX IF NOT EXISTS idx_analytics_event_time ON analytics_events (event_name, created_at DESC)`);

  await p.query(`
    CREATE TABLE IF NOT EXISTS feedbacks (
      id VARCHAR(64) PRIMARY KEY,
      user_id VARCHAR(255),
      reporter_name VARCHAR(255),
      reporter_email VARCHAR(255),
      category VARCHAR(64) NOT NULL,
      subject VARCHAR(255) NOT NULL,
      message TEXT NOT NULL,
      page_url VARCHAR(512),
      screenshots JSONB NOT NULL DEFAULT '[]'::jsonb,
      metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
      status VARCHAR(32) NOT NULL DEFAULT 'new',
      admin_notes TEXT DEFAULT '',
      resolved_at BIGINT,
      created_at BIGINT NOT NULL,
      updated_at BIGINT NOT NULL
    )
  `);
  await p.query(`CREATE INDEX IF NOT EXISTS idx_feedbacks_created ON feedbacks (created_at DESC)`);
  await p.query(`CREATE INDEX IF NOT EXISTS idx_feedbacks_cat_status ON feedbacks (category, status, created_at DESC)`);

  await p.query(`
    CREATE TABLE IF NOT EXISTS user_legal_acceptances (
      id VARCHAR(128) PRIMARY KEY,
      user_id VARCHAR(255) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      terms_version VARCHAR(64) NOT NULL,
      privacy_version VARCHAR(64) NOT NULL,
      acceptance_type VARCHAR(64) NOT NULL DEFAULT 'onboarding',
      age_confirmed_18_plus BOOLEAN NOT NULL DEFAULT FALSE,
      analytics_opt_in BOOLEAN NOT NULL DEFAULT FALSE,
      acceptance_source VARCHAR(64) NOT NULL DEFAULT 'web',
      accepted_at BIGINT NOT NULL,
      withdrawn_at BIGINT,
      updated_at BIGINT NOT NULL,
      UNIQUE (user_id, terms_version, privacy_version)
    )
  `);
  await p.query(`CREATE INDEX IF NOT EXISTS idx_legal_accept_user ON user_legal_acceptances (user_id, accepted_at DESC)`);

  await p.query(`
    CREATE TABLE IF NOT EXISTS deleted_user_tombstones (
      user_id VARCHAR(255) PRIMARY KEY,
      deleted_at BIGINT NOT NULL
    )
  `);

  // Safe non-destructive user operational metadata columns
  for (const colSql of [
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS admin_notes TEXT DEFAULT ''`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS last_active_at BIGINT`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS auth_method VARCHAR(32) DEFAULT 'google'`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS extension_version VARCHAR(32)`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS extension_browser VARCHAR(32)`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS extension_connected_at BIGINT`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS session_revoked_at BIGINT`
  ]) {
    try { await p.query(colSql); } catch (e) {}
  }

  // Persistent platform configuration & revision history
  await p.query(`
    CREATE TABLE IF NOT EXISTS platform_config (
      key VARCHAR(64) PRIMARY KEY,
      value JSONB NOT NULL DEFAULT '{}'::jsonb,
      updated_by VARCHAR(255),
      updated_at BIGINT NOT NULL
    )
  `);

  await p.query(`
    CREATE TABLE IF NOT EXISTS platform_config_revisions (
      id VARCHAR(64) PRIMARY KEY,
      config_key VARCHAR(64) NOT NULL,
      value JSONB NOT NULL DEFAULT '{}'::jsonb,
      updated_by VARCHAR(255),
      reason TEXT,
      created_at BIGINT NOT NULL
    )
  `);
  await p.query(`CREATE INDEX IF NOT EXISTS idx_platform_cfg_rev ON platform_config_revisions (config_key, created_at DESC)`);

  // Declarative portal selector registry & revision history
  await p.query(`
    CREATE TABLE IF NOT EXISTS portal_configs (
      portal_key VARCHAR(64) PRIMARY KEY,
      name VARCHAR(128) NOT NULL,
      domain VARCHAR(255) NOT NULL,
      url_pattern VARCHAR(512) NOT NULL,
      tier INT NOT NULL DEFAULT 2,
      enabled BOOLEAN NOT NULL DEFAULT TRUE,
      draft_fields JSONB,
      published_fields JSONB NOT NULL DEFAULT '{}'::jsonb,
      version INT NOT NULL DEFAULT 1,
      compatibility_status VARCHAR(32) NOT NULL DEFAULT 'unverified',
      last_verified_at BIGINT,
      failure_count INT NOT NULL DEFAULT 0,
      updated_by VARCHAR(255),
      updated_at BIGINT NOT NULL
    )
  `);

  await p.query(`
    CREATE TABLE IF NOT EXISTS portal_config_revisions (
      id VARCHAR(64) PRIMARY KEY,
      portal_key VARCHAR(64) NOT NULL,
      version INT NOT NULL,
      fields JSONB NOT NULL DEFAULT '{}'::jsonb,
      updated_by VARCHAR(255),
      note TEXT,
      created_at BIGINT NOT NULL
    )
  `);
  await p.query(`CREATE INDEX IF NOT EXISTS idx_portal_cfg_rev ON portal_config_revisions (portal_key, version DESC)`);

  // Bounded operational security events (separate from marketing analytics)
  await p.query(`
    CREATE TABLE IF NOT EXISTS security_events (
      id VARCHAR(64) PRIMARY KEY,
      event_type VARCHAR(64) NOT NULL,
      severity VARCHAR(16) NOT NULL DEFAULT 'info',
      actor_id VARCHAR(255),
      target_id VARCHAR(255),
      ip_hash VARCHAR(64),
      summary TEXT NOT NULL,
      metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at BIGINT NOT NULL
    )
  `);
  await p.query(`CREATE INDEX IF NOT EXISTS idx_security_events_time ON security_events (event_type, created_at DESC)`);

  // Transactional email attempt log (no secrets/PII bodies)
  await p.query(`
    CREATE TABLE IF NOT EXISTS email_attempts (
      id VARCHAR(64) PRIMARY KEY,
      recipient_masked VARCHAR(255),
      template VARCHAR(64) NOT NULL,
      status VARCHAR(32) NOT NULL,
      provider VARCHAR(32) NOT NULL,
      idempotency_key VARCHAR(128),
      error_message TEXT,
      created_at BIGINT NOT NULL
    )
  `);
  await p.query(`CREATE INDEX IF NOT EXISTS idx_email_attempts_time ON email_attempts (created_at DESC)`);

  await p.query(`
    CREATE TABLE IF NOT EXISTS user_acquisition (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      reported_source VARCHAR(64),
      reported_source_details TEXT,
      response_status VARCHAR(24) NOT NULL DEFAULT 'unanswered',
      observed_source VARCHAR(64),
      utm_source VARCHAR(80),
      utm_medium VARCHAR(80),
      utm_campaign VARCHAR(120),
      utm_content VARCHAR(120),
      referrer_domain VARCHAR(255),
      recorded_at BIGINT NOT NULL,
      updated_at BIGINT NOT NULL,
      attribution_schema_version INTEGER NOT NULL DEFAULT 1
    )
  `);
  await p.query(`CREATE INDEX IF NOT EXISTS idx_user_acq_reported ON user_acquisition (reported_source)`);
  await p.query(`CREATE INDEX IF NOT EXISTS idx_user_acq_observed ON user_acquisition (observed_source)`);
  await p.query(`CREATE INDEX IF NOT EXISTS idx_user_acq_status ON user_acquisition (response_status)`);
  await p.query(`CREATE INDEX IF NOT EXISTS idx_user_acq_recorded ON user_acquisition (recorded_at DESC)`);
  await p.query(`CREATE INDEX IF NOT EXISTS idx_user_acq_utm ON user_acquisition (utm_source, utm_campaign)`);

  await p.query(`
    CREATE TABLE IF NOT EXISTS revoked_tokens (
      token_hash VARCHAR(64) PRIMARY KEY,
      expires_at BIGINT NOT NULL,
      revoked_at BIGINT NOT NULL
    )
  `);
  await p.query(`CREATE INDEX IF NOT EXISTS idx_revoked_tokens_exp ON revoked_tokens (expires_at)`);
  await p.query(`
    CREATE TABLE IF NOT EXISTS security_rate_limits (
      bucket_key VARCHAR(255) PRIMARY KEY,
      hits INT NOT NULL DEFAULT 1,
      window_reset_at BIGINT NOT NULL,
      updated_at BIGINT NOT NULL
    )
  `);
  await p.query(`CREATE INDEX IF NOT EXISTS idx_sec_rate_limits_reset ON security_rate_limits (window_reset_at)`);
  try {
    const revRows = await p.query(
      "SELECT token_hash, expires_at FROM revoked_tokens WHERE expires_at > $1 ORDER BY revoked_at DESC LIMIT 10000",
      [Date.now()]
    );
    _pgRevokedCache.clear();
    for (const r of revRows.rows) {
      _pgRevokedCache.set(r.token_hash, Number(r.expires_at));
    }
    _revokedTokensHydrated = true;
  } catch (e) {}

  // Safe non-destructive FK migration: preserve statutory payment/refund/receipt records on user deletion
  try {
    for (const tbl of ["payment_orders", "payments", "refunds", "payment_receipts"]) {
      await p.query(`ALTER TABLE ${tbl} ALTER COLUMN user_id DROP NOT NULL`);
      await p.query(`
        DO $$
        DECLARE fk_name TEXT;
        BEGIN
          SELECT c.conname INTO fk_name
            FROM pg_constraint c
            JOIN pg_class t ON c.conrelid = t.oid
           WHERE t.relname = '${tbl}' AND c.contype = 'f'
             AND pg_get_constraintdef(c.oid) LIKE '%REFERENCES users(id)%'
           LIMIT 1;
          IF fk_name IS NOT NULL THEN
            EXECUTE format('ALTER TABLE ${tbl} DROP CONSTRAINT %I', fk_name);
            EXECUTE 'ALTER TABLE ${tbl} ADD CONSTRAINT ${tbl}_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL';
          END IF;
        END $$;
      `);
    }
  } catch (e) {}

  // Enable Row Level Security (RLS) on all tables (SEC-RLS)
  try {
    await p.query(`
      ALTER TABLE users ENABLE ROW LEVEL SECURITY;
      ALTER TABLE userdata ENABLE ROW LEVEL SECURITY;
      ALTER TABLE reports ENABLE ROW LEVEL SECURITY;
      ALTER TABLE telemetry ENABLE ROW LEVEL SECURITY;
      ALTER TABLE payment_orders ENABLE ROW LEVEL SECURITY;
      ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
      ALTER TABLE webhook_events ENABLE ROW LEVEL SECURITY;
      ALTER TABLE subscription_entitlements ENABLE ROW LEVEL SECURITY;
      ALTER TABLE refunds ENABLE ROW LEVEL SECURITY;
      ALTER TABLE usage_counters ENABLE ROW LEVEL SECURITY;
      ALTER TABLE usage_operations ENABLE ROW LEVEL SECURITY;
      ALTER TABLE payment_receipts ENABLE ROW LEVEL SECURITY;
      ALTER TABLE admin_audit_logs ENABLE ROW LEVEL SECURITY;
      ALTER TABLE analytics_events ENABLE ROW LEVEL SECURITY;
      ALTER TABLE feedbacks ENABLE ROW LEVEL SECURITY;
      ALTER TABLE user_legal_acceptances ENABLE ROW LEVEL SECURITY;
      ALTER TABLE deleted_user_tombstones ENABLE ROW LEVEL SECURITY;
      ALTER TABLE platform_config ENABLE ROW LEVEL SECURITY;
      ALTER TABLE platform_config_revisions ENABLE ROW LEVEL SECURITY;
      ALTER TABLE portal_configs ENABLE ROW LEVEL SECURITY;
      ALTER TABLE portal_config_revisions ENABLE ROW LEVEL SECURITY;
      ALTER TABLE security_events ENABLE ROW LEVEL SECURITY;
      ALTER TABLE email_attempts ENABLE ROW LEVEL SECURITY;
      ALTER TABLE user_acquisition ENABLE ROW LEVEL SECURITY;
      ALTER TABLE revoked_tokens ENABLE ROW LEVEL SECURITY;
      ALTER TABLE security_rate_limits ENABLE ROW LEVEL SECURITY;
    `);
  } catch (e) {
    // Non-fatal if DB role lacks superuser/owner privileges in dev
  }
  try {
    await p.query(`
      REVOKE ALL ON TABLE
        users, userdata, reports, telemetry,
        payment_orders, payments, webhook_events, subscription_entitlements,
        refunds, usage_counters, usage_operations, payment_receipts,
        admin_audit_logs, analytics_events, feedbacks,
        user_legal_acceptances, deleted_user_tombstones,
        platform_config, platform_config_revisions,
        portal_configs, portal_config_revisions,
        security_events, email_attempts, user_acquisition,
        revoked_tokens, security_rate_limits
      FROM anon, authenticated, PUBLIC;
    `);
  } catch (e) {
    // Non-fatal on standard PostgreSQL where Supabase anon/authenticated roles do not exist
  }

  // Ensure default users exist only when explicitly enabled (e.g. initial setup / development)
  if (process.env.SEED_DEFAULT_USERS === "true") {
    console.log("[DB] Seeding default development users...");
    const candidateHash = "$2b$10$.e2vkzVHk2KP.yzsmc4QEuMZaNqW7gzu/gNNxCVbJfJrHEDPUj6aq";
    const adminHash = "$2b$10$T8Z65cO6n/H.0CFp0jd6vewWcFD2sjmyznwxE7LFiEkLn9fKwP84O";

    // Upsert Candidate
    await p.query(
      "INSERT INTO users (id, email, name, password_hash, role, tier, created_at, last_sync) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT (id) DO UPDATE SET password_hash = EXCLUDED.password_hash, role = EXCLUDED.role, email = EXCLUDED.email",
      ["u_0n89pch3tr59", "candidate@jobxapply.app", "John Candidate", candidateHash, "user", "free", Date.now(), Date.now()]
    );
    await p.query(
      "INSERT INTO userdata (user_id, profile, applications) VALUES ($1, $2, $3) ON CONFLICT (user_id) DO NOTHING",
      ["u_0n89pch3tr59", null, JSON.stringify([])]
    );

    // Upsert Admin
    await p.query(
      "INSERT INTO users (id, email, name, password_hash, role, tier, created_at, last_sync) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT (id) DO UPDATE SET password_hash = EXCLUDED.password_hash, role = EXCLUDED.role, email = EXCLUDED.email",
      ["u_admin12345678", "admin@jobxapply.app", "Admin User", adminHash, "admin", "free", Date.now(), Date.now()]
    );
    await p.query(
      "INSERT INTO userdata (user_id, profile, applications) VALUES ($1, $2, $3) ON CONFLICT (user_id) DO NOTHING",
      ["u_admin12345678", null, JSON.stringify([])]
    );
    console.log("[DB] Default development users seeded.");
  }
}

function resolvePgSslOption(connStr) {
  if (!connStr) return false;
  const isProduction = process.env.NODE_ENV === "production";
  const isLocal = /@(localhost|127\.0\.0\.1)(:|\/|$)/i.test(connStr) || /sslmode=disable/i.test(connStr);
  if (!isProduction && isLocal && process.env.DB_SSL_REJECT_UNAUTHORIZED !== "true") {
    return false;
  }
  const caPem = process.env.DB_SSL_CA_CERT
    ? process.env.DB_SSL_CA_CERT.replace(/\\n/g, "\n")
    : (process.env.PGSSLROOTCERT && fs.existsSync(process.env.PGSSLROOTCERT)
        ? fs.readFileSync(process.env.PGSSLROOTCERT, "utf8")
        : undefined);
  const rejectUnauth = isProduction || process.env.DB_SSL_REJECT_UNAUTHORIZED === "true";
  const ssl = { rejectUnauthorized: rejectUnauth };
  if (caPem) ssl.ca = caPem;
  if (isProduction) {
    const dbHost = new URL(connStr).hostname.replace(/^\[|\]$/g, "");
    ssl.checkServerIdentity = (_, cert) => checkServerIdentity(dbHost, cert);
  }
  return ssl;
}

function sanitizePgErrorMessage(err) {
  if (process.env.NODE_ENV === "production") {
    return /^[0-9A-Z_]{2,32}$/.test(err?.code || "") ? err.code : "database_operation_failed";
  }
  const raw = String((err && err.message) || err || "Database error");
  return raw.replace(/postgres(?:ql)?:\/\/[^\s'"]+/gi, "postgresql://[redacted]").slice(0, 240);
}

let _pgProbeInFlight = null;
let _pgRecoveryTimer = null;
let _pgRecoveryAttempt = 0;
let _pgClosing = false;
let _revokedTokensHydrated = false;
const _pgRevokedCache = new Map();

function clearPgRecoveryTimer() {
  if (_pgRecoveryTimer) {
    clearTimeout(_pgRecoveryTimer);
    _pgRecoveryTimer = null;
  }
}

async function probePgHealth({ timeoutMs = 3000, reason = "probe" } = {}) {
  if (!pool || _pgClosing) return false;
  if (_pgProbeInFlight) return _pgProbeInFlight;

  _pgProbeInFlight = (async () => {
    let timer = null;
    try {
      const timeoutPromise = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("PostgreSQL health probe timeout")), timeoutMs);
        if (typeof timer.unref === "function") timer.unref();
      });
      await Promise.race([pool.query("SELECT 1"), timeoutPromise]);
      if (!pgInitialized) {
        await initializeDatabase(pool);
        pgInitialized = true;
      }
      const wasDown = !usePg;
      usePg = true;
      pgInitError = null;
      _pgRecoveryAttempt = 0;
      clearPgRecoveryTimer();
      if (wasDown) {
        console.log(`[DB] PostgreSQL recovered (${reason}).`);
        pool.query(
          `INSERT INTO security_events (id, event_type, severity, summary, metadata, created_at)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [`sec_${Date.now()}_rec`, "db_recovered", "info", `PostgreSQL recovered (${reason})`, JSON.stringify({ reason }), Date.now()]
        ).catch(() => {});
      }
      return true;
    } catch (err) {
      pgInitError = sanitizePgErrorMessage(err);
      if (process.env.NODE_ENV === "production") {
        usePg = false;
      }
      console.error(`[DB] PostgreSQL health probe failed (${reason}):`, pgInitError);
      return false;
    } finally {
      if (timer) clearTimeout(timer);
      _pgProbeInFlight = null;
    }
  })();

  return _pgProbeInFlight;
}

function schedulePgRecoveryProbe({ immediate = false, reason = "recovery" } = {}) {
  if (!pool || _pgClosing) return;
  if (immediate && !_pgProbeInFlight) {
    clearPgRecoveryTimer();
    probePgHealth({ reason }).then((ok) => {
      if (!ok) schedulePgRecoveryProbe({ immediate: false, reason });
    });
    return;
  }
  if (_pgRecoveryTimer) return;
  const baseMs = Math.min(30000, 2000 * Math.pow(2, Math.min(_pgRecoveryAttempt, 4)));
  const jitterMs = Math.floor(Math.random() * 500);
  _pgRecoveryAttempt += 1;
  _pgRecoveryTimer = setTimeout(() => {
    _pgRecoveryTimer = null;
    probePgHealth({ reason }).then((ok) => {
      if (!ok) schedulePgRecoveryProbe({ immediate: false, reason });
    });
  }, baseMs + jitterMs);
  if (typeof _pgRecoveryTimer.unref === "function") _pgRecoveryTimer.unref();
}

const DATABASE_URL = process.env.DATABASE_URL;
if (DATABASE_URL) {
  try {
    pool = new Pool({
      connectionString: DATABASE_URL,
      ssl: resolvePgSslOption(DATABASE_URL),
      max: 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000,
      ...(process.env.NODE_ENV === "production" ? { statement_timeout: 15000 } : {})
    });
    pool.on("error", (err) => {
      const safeMsg = sanitizePgErrorMessage(err);
      console.error("[DB] Unexpected PostgreSQL pool error:", safeMsg);
      // Do not permanently disable PG on a transient idle-client error; run a single-flight probe instead.
      schedulePgRecoveryProbe({ immediate: true, reason: "pool_error" });
    });
    pool.query("SELECT NOW()")
      .then(async () => {
        try {
          await initializeDatabase(pool);
          usePg = true;
          pgInitialized = true;
          pgInitError = null;
          _pgRecoveryAttempt = 0;
          console.log("[DB] Connection established: Supabase PostgreSQL Cloud DB is ACTIVE.");
        } catch (e) {
          usePg = false;
          pgInitialized = false;
          pgInitError = sanitizePgErrorMessage(e);
          console.error("[DB] Database schema initialization failed (fail-closed):", pgInitError);
          schedulePgRecoveryProbe({ immediate: false, reason: "init_retry" });
        }
      })
      .catch(err => {
        usePg = false;
        pgInitialized = false;
        pgInitError = sanitizePgErrorMessage(err);
        console.error("[DB] PostgreSQL connection failed:", pgInitError);
        schedulePgRecoveryProbe({ immediate: false, reason: "startup_retry" });
      });
  } catch (err) {
    usePg = false;
    pgInitialized = false;
    pgInitError = sanitizePgErrorMessage(err);
    console.error("[DB] Failed to construct pg Pool:", pgInitError);
  }
}

// ─── Async Write Queue — prevents race conditions on concurrent file writes ──
// Each file path gets its own Promise chain. Concurrent writes to the same
// file are serialised; concurrent writes to different files run in parallel.
const _writeQueues = new Map();
const _profileWriteQueues = new Map();

function safeWriteFile(filePath, data, { requirePersistence = false } = {}) {
  if (process.env.NODE_ENV === "production") throw new Error("Local storage is disabled in production");
  const json = JSON.stringify(data, null, 2);
  const prev = _writeQueues.get(filePath) || Promise.resolve();
  const next = prev.then(async () => {
    const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
    await fs.promises.writeFile(tmpPath, json, "utf8");
    await fs.promises.rename(tmpPath, filePath);
  });
  const writeQueue = next.catch(e => {
    console.error(`[DB] Write failed for ${filePath}:`, e);
  });
  _writeQueues.set(filePath, writeQueue);
  void writeQueue.then(() => {
    if (_writeQueues.get(filePath) === writeQueue) _writeQueues.delete(filePath);
  });
  return requirePersistence ? next : writeQueue;
}

function loadRegistry() {
  try {
    if (fs.existsSync(USER_INDEX_FILE)) {
      const content = fs.readFileSync(USER_INDEX_FILE, "utf8").trim();
      if (content) return JSON.parse(content);
    }
  } catch (e) {
    console.error("Error loading user registry:", e);
  }
  return [];
}

function saveRegistry(registry) {
  return safeWriteFile(USER_INDEX_FILE, registry);
}

function loadReports() {
  try {
    if (fs.existsSync(REPORTS_FILE)) {
      return JSON.parse(fs.readFileSync(REPORTS_FILE, "utf8"));
    }
  } catch (e) {
    console.error("Error loading reports:", e);
  }
  return [];
}

function saveReports(reports) {
  safeWriteFile(REPORTS_FILE, reports);
}

function loadTelemetry() {
  try {
    if (fs.existsSync(TELEMETRY_FILE)) {
      const content = fs.readFileSync(TELEMETRY_FILE, "utf8").trim();
      if (content) {
        return JSON.parse(content);
      }
    }
  } catch (e) {
    // Ignore transient parse error during concurrent write
  }
  return { pageViews: 0, apiRequests: 0 };
}

function saveTelemetry(data) {
  safeWriteFile(TELEMETRY_FILE, data);
}

function getUserFilePath(userId) {
  const safeId = String(userId || "").replace(/[^a-zA-Z0-9_\-]/g, "");
  if (!safeId) throw new Error("Invalid User ID");
  return path.join(USERS_DIR, `${safeId}.json`);
}

function loadUserData(userId) {
  const file = getUserFilePath(userId);
  try {
    if (fs.existsSync(file)) {
      return JSON.parse(fs.readFileSync(file, "utf8"));
    }
  } catch (e) {
    console.error(`Error loading user data for ${userId}:`, e);
  }
  return { profile: null, applications: [] };
}

function saveUserData(userId, data, options) {
  return safeWriteFile(getUserFilePath(userId), data, options);
}

// ─── DB Interface Exports ──────────────────────────────────────────────────
function sanitizeForBackup(data) {
  if (!data || typeof data !== "object") return data;
  if (Array.isArray(data)) return data.map(sanitizeForBackup);
  const copy = { ...data };
  delete copy.passwordHash;
  delete copy.password_hash;
  delete copy.passcodeHash;
  delete copy.passcode_hash;
  delete copy.resetToken;
  delete copy.reset_token;
  delete copy.resetTokenHash;
  delete copy.reset_token_hash;
  delete copy.reset_token_expiry;
  delete copy.resetTokenExpiry;
  for (const key of Object.keys(copy)) {
    if (copy[key] && typeof copy[key] === "object") {
      copy[key] = sanitizeForBackup(copy[key]);
    }
  }
  return copy;
}

module.exports = {
  async withMarketingTransaction(operation) {
    if (!pool || !this.isPgAvailable()) throw new Error("Marketing storage unavailable");
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const result = await operation(client);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  },
  async withMarketingWorkspace(update) {
    if (!pool || !this.isPgAvailable()) throw new Error("Marketing storage unavailable");
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const result = await client.query("SELECT state FROM public.marketing_workspace WHERE id = 1 FOR UPDATE");
      if (!result.rowCount) throw new Error("Marketing workspace missing");
      const state = result.rows[0].state;
      if (update && await update(state, client) !== false) {
        await client.query("UPDATE public.marketing_workspace SET state = $1 WHERE id = 1", [JSON.stringify(state)]);
      }
      await client.query("COMMIT");
      return state;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  },
  // Authentication / Users
  async createUserOnSync({ id, email, name, role = "user", tier = "free" }) {
    if (usePg) {
      const emailLower = email.toLowerCase();
      const existing = await pool.query("SELECT id FROM users WHERE LOWER(email) = $1", [emailLower]);
      if (existing.rows.length > 0) return;
      await pool.query(
        "INSERT INTO users (id, email, name, role, tier, created_at, last_sync) VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (id) DO NOTHING",
        [id, emailLower, name || "", role, tier, Date.now(), Date.now()]
      );
      await pool.query(
        "INSERT INTO userdata (user_id, profile, applications) VALUES ($1, $2, $3) ON CONFLICT (user_id) DO NOTHING",
        [id, null, JSON.stringify([])]
      );
      return;
    }
    const registry = loadRegistry();
    if (registry.find(u => u.email.toLowerCase() === email.toLowerCase())) return;
    const newUser = {
      id,
      email: email.toLowerCase(),
      name: name || "",
      role,
      tier,
      createdAt: Date.now(),
      lastSync: Date.now()
    };
    registry.push(newUser);
    await saveRegistry(registry);
  },

  async createUser({ email, name, passwordHash, role = "user" }) {
    if (usePg) {
      const emailLower = email.toLowerCase();
      const existing = await pool.query("SELECT id FROM users WHERE LOWER(email) = $1", [emailLower]);
      if (existing.rows.length > 0) {
        throw new Error("User already exists");
      }
      const userId = "u_" + Math.random().toString(36).substring(2, 15);
      await pool.query(
        "INSERT INTO users (id, email, name, password_hash, role, tier, created_at, last_sync) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)",
        [userId, emailLower, name || "", passwordHash, role, "free", Date.now(), Date.now()]
      );
      await pool.query(
        "INSERT INTO userdata (user_id, profile, applications) VALUES ($1, $2, $3)",
        [userId, null, JSON.stringify([])]
      );
      return {
        id: userId,
        email: emailLower,
        name: name || "",
        passwordHash,
        role,
        tier: "free",
        createdAt: Date.now(),
        lastSync: Date.now()
      };
    }

    const registry = loadRegistry();
    if (registry.find(u => u.email.toLowerCase() === email.toLowerCase())) {
      throw new Error("User already exists");
    }
    const userId = "u_" + Math.random().toString(36).substring(2, 15);
    const newUser = {
      id: userId,
      email: email.toLowerCase(),
      name: name || "",
      passwordHash,
      role,
      tier: "free",
      createdAt: Date.now(),
      lastSync: Date.now()
    };
    registry.push(newUser);
    saveRegistry(registry);
    saveUserData(userId, { profile: null, applications: [] });
    return newUser;
  },

  async getUserByEmail(email) {
    if (usePg) {
      const res = await pool.query("SELECT * FROM users WHERE LOWER(email) = $1", [email.toLowerCase()]);
      if (res.rows.length === 0) return null;
      const u = res.rows[0];
      return {
        id: u.id,
        email: u.email,
        name: u.name,
        passwordHash: u.password_hash,
        role: u.role,
        tier: u.tier,
        status: u.status || "active",
        createdAt: Number(u.created_at),
        lastSync: Number(u.last_sync),
        passcodeHash: u.passcode_hash,
        sessionRevokedAt: Number(u.session_revoked_at || 0),
        adminNotes: u.admin_notes || "",
        lastActiveAt: Number(u.last_active_at || u.last_sync || u.created_at || 0),
        authMethod: u.auth_method || "google",
        extensionVersion: u.extension_version || "",
        extensionBrowser: u.extension_browser || "",
        extensionConnectedAt: Number(u.extension_connected_at || 0)
      };
    }

    const registry = loadRegistry();
    return registry.find(u => u.email.toLowerCase() === email.toLowerCase()) || null;
  },

  async getUserById(id) {
    if (usePg) {
      const res = await pool.query("SELECT * FROM users WHERE id = $1", [id]);
      if (res.rows.length === 0) return null;
      const u = res.rows[0];
      return {
        id: u.id,
        email: u.email,
        name: u.name,
        passwordHash: u.password_hash,
        role: u.role,
        tier: u.tier,
        status: u.status || "active",
        createdAt: Number(u.created_at),
        lastSync: Number(u.last_sync),
        passcodeHash: u.passcode_hash,
        sessionRevokedAt: Number(u.session_revoked_at || 0),
        adminNotes: u.admin_notes || "",
        lastActiveAt: Number(u.last_active_at || u.last_sync || u.created_at || 0),
        authMethod: u.auth_method || "google",
        extensionVersion: u.extension_version || "",
        extensionBrowser: u.extension_browser || "",
        extensionConnectedAt: Number(u.extension_connected_at || 0)
      };
    }

    const registry = loadRegistry();
    return registry.find(u => u.id === id) || null;
  },

  async getUserByPasscodeHash(passcodeHash) {
    if (!passcodeHash) return null;
    if (usePg) {
      const res = await pool.query("SELECT * FROM users WHERE passcode_hash = $1", [passcodeHash]);
      if (res.rows.length === 0) return null;
      const u = res.rows[0];
      return {
        id: u.id,
        email: u.email,
        name: u.name,
        passwordHash: u.password_hash,
        role: u.role,
        tier: u.tier,
        status: u.status || "active",
        createdAt: Number(u.created_at),
        lastSync: Number(u.last_sync),
        passcodeHash: u.passcode_hash,
        sessionRevokedAt: Number(u.session_revoked_at || 0),
        adminNotes: u.admin_notes || "",
        lastActiveAt: Number(u.last_active_at || u.last_sync || u.created_at || 0),
        authMethod: u.auth_method || "google",
        extensionVersion: u.extension_version || "",
        extensionBrowser: u.extension_browser || "",
        extensionConnectedAt: Number(u.extension_connected_at || 0)
      };
    }

    const registry = loadRegistry();
    return registry.find(u => u.passcodeHash === passcodeHash) || null;
  },

  async updateUserPasscodeHash(userId, passcodeHash) {
    if (usePg) {
      const res = await pool.query("UPDATE users SET passcode_hash = $1 WHERE id = $2", [passcodeHash, userId]);
      return res.rowCount > 0;
    }

    const registry = loadRegistry();
    const user = registry.find(u => u.id === userId);
    if (user) {
      user.passcodeHash = passcodeHash;
      saveRegistry(registry);
      return true;
    }
    return false;
  },

  async updateUserCredentials(userId, { email, name, passwordHash }) {
    if (usePg) {
      const res = await pool.query(
        "UPDATE users SET email = $1, name = $2, password_hash = $3 WHERE id = $4",
        [email, name, passwordHash, userId]
      );
      return res.rowCount > 0;
    }

    const registry = loadRegistry();
    const user = registry.find(u => u.id === userId);
    if (user) {
      user.email = email;
      user.name = name;
      user.passwordHash = passwordHash;
      saveRegistry(registry);
      return true;
    }
    return false;
  },

  async setUserResetToken(email, tokenHash, expiry) {
    if (usePg) {
      const res = await pool.query(
        "UPDATE users SET reset_token_hash = $1, reset_token_expiry = $2 WHERE email = $3",
        [tokenHash, expiry, email.toLowerCase().trim()]
      );
      return res.rowCount > 0;
    }

    const registry = loadRegistry();
    const user = registry.find(u => u.email.toLowerCase().trim() === email.toLowerCase().trim());
    if (user) {
      user.resetTokenHash = tokenHash;
      user.resetTokenExpiry = expiry;
      saveRegistry(registry);
      return true;
    }
    return false;
  },

  async getUserByResetToken(tokenHash) {
    if (usePg) {
      const res = await pool.query(
        "SELECT * FROM users WHERE reset_token_hash = $1",
        [tokenHash]
      );
      if (res.rows.length === 0) return null;
      const u = res.rows[0];
      return {
        id: u.id,
        email: u.email,
        name: u.name,
        passwordHash: u.password_hash,
        role: u.role,
        tier: u.tier,
        status: u.status || "active",
        createdAt: Number(u.created_at),
        lastSync: Number(u.last_sync),
        resetTokenHash: u.reset_token_hash,
        resetTokenExpiry: u.reset_token_expiry ? Number(u.reset_token_expiry) : null
      };
    }

    const registry = loadRegistry();
    const u = registry.find(u => u.resetTokenHash === tokenHash);
    if (!u) return null;
    return {
      id: u.id,
      email: u.email,
      name: u.name,
      passwordHash: u.passwordHash,
      role: u.role,
      tier: u.tier,
      createdAt: u.createdAt,
      lastSync: u.lastSync,
      resetTokenHash: u.resetTokenHash,
      resetTokenExpiry: u.resetTokenExpiry
    };
  },

  async clearUserResetToken(userId) {
    if (usePg) {
      await pool.query(
        "UPDATE users SET reset_token_hash = NULL, reset_token_expiry = NULL WHERE id = $1",
        [userId]
      );
      return true;
    }

    const registry = loadRegistry();
    const user = registry.find(u => u.id === userId);
    if (user) {
      delete user.resetTokenHash;
      delete user.resetTokenExpiry;
      saveRegistry(registry);
      return true;
    }
    return false;
  },

  async getUsersList() {
    if (usePg) {
      const res = await pool.query(`
        SELECT u.id, u.email, u.name, u.role, u.tier, u.status, u.created_at, u.last_sync, u.passcode_hash,
               d.profile, d.applications
        FROM users u
        LEFT JOIN userdata d ON u.id = d.user_id
        ORDER BY u.created_at DESC
      `);
      return res.rows.map(u => {
        let appCount = 0;
        let targetRole = "";
        let profileSummary = "";
        if (u.applications) {
          try {
            const apps = typeof u.applications === "string" ? JSON.parse(u.applications) : u.applications;
            if (Array.isArray(apps)) appCount = apps.length;
          } catch(e) {}
        }
        if (u.profile) {
          try {
            const p = typeof u.profile === "string" ? JSON.parse(u.profile) : u.profile;
            targetRole = p.targetRole || p.headline || "";
            profileSummary = p.summary || p.bio || "";
          } catch(e) {}
        }
        return {
          id: u.id,
          email: u.email,
          name: u.name,
          role: u.role,
          tier: u.tier,
          status: u.status || "active",
          createdAt: Number(u.created_at),
          lastSync: Number(u.last_sync),
          passcodeHash: u.passcode_hash,
          hasProfile: Boolean(u.profile),
          applicationsCount: appCount,
          targetRole: targetRole,
          summary: profileSummary
        };
      });
    }

    const registry = loadRegistry();
    return registry.map(({ passwordHash, ...rest }) => {
      const userData = loadUserData(rest.id);
      let appCount = 0;
      let targetRole = "";
      let profileSummary = "";
      if (Array.isArray(userData.applications)) appCount = userData.applications.length;
      if (userData.profile) {
        targetRole = userData.profile.targetRole || userData.profile.headline || "";
        profileSummary = userData.profile.summary || userData.profile.bio || "";
      }
      return {
        ...rest,
        hasProfile: Boolean(userData.profile),
        applicationsCount: appCount,
        targetRole: targetRole,
        summary: profileSummary
      };
    });
  },

  // Lightweight initialization check — avoids full getUsersList scan on every request
  async hasAnyUsers() {
    if (usePg) {
      const res = await pool.query("SELECT 1 FROM users LIMIT 1");
      return res.rows.length > 0;
    }
    return loadRegistry().length > 0;
  },

  async deleteUser(userId) {
    const now = Date.now();
    if (usePg && pool) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const marketing = await client.query("SELECT to_regclass('public.marketing_contacts') AS relation");
        if (marketing.rows[0].relation) {
          const contacts = await client.query(`
            UPDATE public.marketing_contacts c SET email=NULL, suppressed_at=COALESCE(suppressed_at,clock_timestamp())
            FROM users u WHERE u.id=$1 AND c.email=lower(u.email) RETURNING c.id`, [userId]);
          if (contacts.rowCount) {
            await client.query(`UPDATE public.marketing_deliveries SET status='suppressed',updated_at=clock_timestamp()
              WHERE contact_id=ANY($1::uuid[]) AND status='queued'`, [contacts.rows.map(row => row.id)]);
          }
        }
        // Preserve financial/accounting records while anonymizing receipt PII
        await client.query(
          `UPDATE payment_receipts
           SET customer_name = NULL,
               customer_email = NULL,
               snapshot = COALESCE(snapshot, '{}'::jsonb) - 'customerName' - 'customerEmail' - 'userEmail' - 'email' - 'name' - 'phone' - 'contact' - 'customer'
           WHERE user_id = $1`,
          [userId]
        );
        // Remove user feedback PII & screenshots
        await client.query("DELETE FROM feedbacks WHERE user_id = $1", [userId]);
        await client.query(
          "INSERT INTO deleted_user_tombstones (user_id, deleted_at) VALUES ($1, $2) ON CONFLICT (user_id) DO UPDATE SET deleted_at = $2",
          [userId, now]
        );
        await client.query("DELETE FROM users WHERE id = $1", [userId]);
        await client.query("COMMIT");
      } catch (err) {
        try { await client.query("ROLLBACK"); } catch (e) {}
        throw err;
      } finally {
        client.release();
      }
      return;
    }

    // Non-PG cleanup: preserve payment/refund/receipt rows (nullifying userId & PII), purge user & profile
    memPaymentStore.deletedUserTombstones.set(userId, now);
    for (const [k, o] of memPaymentStore.orders.entries()) {
      if (o.userId === userId) memPaymentStore.orders.set(k, { ...o, userId: null });
    }
    for (const [k, p] of memPaymentStore.payments.entries()) {
      if (p.userId === userId) memPaymentStore.payments.set(k, { ...p, userId: null });
    }
    for (const [k, r] of memPaymentStore.refunds.entries()) {
      if (r.userId === userId) memPaymentStore.refunds.set(k, { ...r, userId: null });
    }
    for (const [k, rc] of memPaymentStore.receipts.entries()) {
      if (rc.userId === userId) {
        const cleanSnap = rc.snapshot && typeof rc.snapshot === "object" ? { ...rc.snapshot } : {};
        ["customerName", "customerEmail", "userEmail", "email", "name", "phone", "contact", "customer"].forEach(f => delete cleanSnap[f]);
        memPaymentStore.receipts.set(k, { ...rc, userId: null, customerName: null, customerEmail: null, snapshot: cleanSnap });
      }
    }
    for (const [k] of memPaymentStore.legalAcceptances.entries()) {
      if (k.startsWith(`${userId}:`)) memPaymentStore.legalAcceptances.delete(k);
    }
    memPaymentStore.userAcquisition.delete(userId);
    const fbList = loadFeedbacksFile().filter(f => f.userId !== userId);
    await saveFeedbacksFile(fbList);

    let registry = loadRegistry();
    registry = registry.filter(u => u.id !== userId);
    saveRegistry(registry);
    const file = getUserFilePath(userId);
    if (fs.existsSync(file)) {
      fs.unlinkSync(file);
    }
  },

  async isUserDeleted(userId) {
    if (!userId) return false;
    if (usePg && pool) {
      const res = await pool.query("SELECT deleted_at FROM deleted_user_tombstones WHERE user_id = $1", [userId]);
      return res.rows.length > 0;
    }
    return memPaymentStore.deletedUserTombstones.has(userId);
  },

  async clearUserDeletedTombstone(userId) {
    if (!userId) return;
    if (usePg && pool) {
      await pool.query("DELETE FROM deleted_user_tombstones WHERE user_id = $1", [userId]);
      return;
    }
    memPaymentStore.deletedUserTombstones.delete(userId);
  },

  async recordLegalAcceptance({ userId, termsVersion, privacyVersion, acceptanceType = "onboarding", ageConfirmed18Plus = true, analyticsOptIn = false, acceptanceSource = "web" }) {
    const now = Date.now();
    const id = `lgl_${now}_${Math.random().toString(36).slice(2, 8)}`;
    const row = {
      id,
      userId,
      termsVersion,
      privacyVersion,
      acceptanceType,
      ageConfirmed18Plus: Boolean(ageConfirmed18Plus),
      analyticsOptIn: Boolean(analyticsOptIn),
      acceptanceSource,
      acceptedAt: now,
      withdrawnAt: null,
      updatedAt: now
    };
    if (usePg && pool) {
      await pool.query(
        `INSERT INTO user_legal_acceptances (id, user_id, terms_version, privacy_version, acceptance_type, age_confirmed_18_plus, analytics_opt_in, acceptance_source, accepted_at, withdrawn_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
         ON CONFLICT (user_id, terms_version, privacy_version) DO UPDATE SET
           age_confirmed_18_plus = EXCLUDED.age_confirmed_18_plus,
           analytics_opt_in = EXCLUDED.analytics_opt_in,
           withdrawn_at = NULL,
           updated_at = EXCLUDED.updated_at`,
        [row.id, row.userId, row.termsVersion, row.privacyVersion, row.acceptanceType, row.ageConfirmed18Plus, row.analyticsOptIn, row.acceptanceSource, row.acceptedAt, null, row.updatedAt]
      );
      return row;
    }
    memPaymentStore.legalAcceptances.set(`${userId}:${termsVersion}:${privacyVersion}`, row);
    return row;
  },

  async getLegalAcceptance(userId, termsVersion = null, privacyVersion = null) {
    if (usePg && pool) {
      const q = (termsVersion && privacyVersion)
        ? "SELECT * FROM user_legal_acceptances WHERE user_id = $1 AND terms_version = $2 AND privacy_version = $3 LIMIT 1"
        : "SELECT * FROM user_legal_acceptances WHERE user_id = $1 ORDER BY accepted_at DESC LIMIT 1";
      const res = await pool.query(q, (termsVersion && privacyVersion) ? [userId, termsVersion, privacyVersion] : [userId]);
      if (!res.rows.length) return null;
      const r = res.rows[0];
      return {
        id: r.id,
        userId: r.user_id,
        termsVersion: r.terms_version,
        privacyVersion: r.privacy_version,
        acceptanceType: r.acceptance_type,
        ageConfirmed18Plus: Boolean(r.age_confirmed_18_plus),
        analyticsOptIn: Boolean(r.analytics_opt_in),
        acceptanceSource: r.acceptance_source,
        acceptedAt: Number(r.accepted_at),
        withdrawnAt: r.withdrawn_at ? Number(r.withdrawn_at) : null,
        updatedAt: Number(r.updated_at)
      };
    }
    if (termsVersion && privacyVersion) {
      return memPaymentStore.legalAcceptances.get(`${userId}:${termsVersion}:${privacyVersion}`) || null;
    }
    const all = Array.from(memPaymentStore.legalAcceptances.values())
      .filter(a => a.userId === userId)
      .sort((a, b) => b.acceptedAt - a.acceptedAt);
    return all[0] || null;
  },

  async updateAnalyticsConsent(userId, analyticsOptIn) {
    const now = Date.now();
    if (usePg && pool) {
      await pool.query(
        "UPDATE user_legal_acceptances SET analytics_opt_in = $1, withdrawn_at = CASE WHEN $1 = FALSE THEN $2::bigint ELSE NULL::bigint END, updated_at = $2::bigint WHERE user_id = $3",
        [Boolean(analyticsOptIn), now, userId]
      );
      return await this.getLegalAcceptance(userId);
    }
    for (const [k, v] of memPaymentStore.legalAcceptances.entries()) {
      if (v.userId === userId) {
        memPaymentStore.legalAcceptances.set(k, {
          ...v,
          analyticsOptIn: Boolean(analyticsOptIn),
          withdrawnAt: analyticsOptIn ? null : now,
          updatedAt: now
        });
      }
    }
    return await this.getLegalAcceptance(userId);
  },

  // Profiles
  async getProfile(userId) {
    if (usePg) {
      const res = await pool.query("SELECT profile FROM userdata WHERE user_id = $1", [userId]);
      const stored = res.rows[0]?.profile;
      return typeof stored === "string" ? JSON.parse(stored) : stored ?? null;
    }

    const data = loadUserData(userId);
    return data.profile;
  },

  async saveProfile(userId, profileData, expectedVersion) {
    if (usePg) {
      const mutation = expectedVersion === undefined || expectedVersion === 0
        ? `INSERT INTO userdata (user_id, profile) VALUES ($1, $2)
           ON CONFLICT (user_id) DO UPDATE SET profile = EXCLUDED.profile
           WHERE $3::text IS NULL OR COALESCE(userdata.profile::jsonb->>'version', '0') = $3`
        : "UPDATE userdata SET profile = $2 WHERE user_id = $1 AND profile::jsonb->>'version' = $3";
      const result = await pool.query(
        `WITH saved AS (${mutation} RETURNING user_id)
         UPDATE users SET last_sync = $4 FROM saved WHERE users.id = saved.user_id`,
        [userId, JSON.stringify(profileData), expectedVersion === undefined ? null : String(expectedVersion), Date.now()]
      );
      return result.rowCount > 0;
    }

    const previous = _profileWriteQueues.get(userId) || Promise.resolve();
    const queued = previous.catch(() => {}).then(async () => {
      const data = loadUserData(userId);
      if (expectedVersion !== undefined && Number(data.profile?.version || 0) !== expectedVersion) return false;
      data.profile = profileData;
      await saveUserData(userId, data, { requirePersistence: true });
      const registry = loadRegistry();
      const user = registry.find(u => u.id === userId);
      if (user) {
        user.lastSync = Date.now();
        saveRegistry(registry);
      }
      return true;
    });
    _profileWriteQueues.set(userId, queued);
    try { return await queued; }
    finally { if (_profileWriteQueues.get(userId) === queued) _profileWriteQueues.delete(userId); }
  },

  // Applications Tracker
  async getApplications(userId) {
    if (usePg) {
      const res = await pool.query("SELECT applications FROM userdata WHERE user_id = $1", [userId]);
      if (res.rows.length === 0 || !res.rows[0].applications) return [];
      return typeof res.rows[0].applications === "string" 
        ? JSON.parse(res.rows[0].applications)
        : res.rows[0].applications;
    }

    const data = loadUserData(userId);
    return data.applications || [];
  },

  async saveApplications(userId, applications) {
    if (usePg) {
      await pool.query(
        "INSERT INTO userdata (user_id, applications) VALUES ($1, $2) ON CONFLICT (user_id) DO UPDATE SET applications = $2",
        [userId, JSON.stringify(applications)]
      );
      return;
    }

    const data = loadUserData(userId);
    data.applications = applications;
    saveUserData(userId, data);
  },

  async saveApplicationsAtomic({ userId, applications, maxLimit = null, expectedRevision }) {
    if (usePg && pool) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await client.query(
          "INSERT INTO userdata (user_id, applications) VALUES ($1, $2) ON CONFLICT (user_id) DO NOTHING",
          [userId, JSON.stringify([])]
        );
        const res = await client.query(
          "SELECT applications FROM userdata WHERE user_id = $1 FOR UPDATE",
          [userId]
        );
        const existingRaw = res.rows[0]?.applications;
        const existingApps = existingRaw
          ? (typeof existingRaw === "string" ? JSON.parse(existingRaw) : existingRaw)
          : [];
        if (expectedRevision !== undefined && createHash("sha256").update(JSON.stringify(existingApps)).digest("hex") !== expectedRevision) {
          await client.query("ROLLBACK");
          return { ok: false, conflict: true };
        }
        const existingCount = Array.isArray(existingApps) ? existingApps.length : 0;
        const incomingCount = Array.isArray(applications) ? applications.length : 0;

        if (maxLimit !== null && incomingCount > maxLimit && incomingCount > existingCount) {
          await client.query("COMMIT");
          return { ok: false, existingCount, attemptedCount: incomingCount, limit: maxLimit };
        }
        await client.query(
          "UPDATE userdata SET applications = $1 WHERE user_id = $2",
          [JSON.stringify(applications), userId]
        );
        await client.query("COMMIT");
        return { ok: true, syncedCount: incomingCount };
      } catch (err) {
        try { await client.query("ROLLBACK"); } catch (e) {}
        throw err;
      } finally {
        client.release();
      }
    }

    // Non-PG serialized atomic check-and-save via memTxQueue
    const run = async () => {
      const data = loadUserData(userId);
      const existingApps = Array.isArray(data.applications) ? data.applications : [];
      if (expectedRevision !== undefined && createHash("sha256").update(JSON.stringify(existingApps)).digest("hex") !== expectedRevision) return { ok: false, conflict: true };
      const existingCount = existingApps.length;
      const incomingCount = Array.isArray(applications) ? applications.length : 0;
      if (maxLimit !== null && incomingCount > maxLimit && incomingCount > existingCount) {
        return { ok: false, existingCount, attemptedCount: incomingCount, limit: maxLimit };
      }
      data.applications = applications;
      await saveUserData(userId, data);
      return { ok: true, syncedCount: incomingCount };
    };
    const next = memTxQueue.then(run, run);
    memTxQueue = next.catch(() => {});
    return next;
  },

  // Reports Queue
  async createReport(report) {
    if (usePg) {
      const newReport = {
        id: "rep_" + Math.random().toString(36).substring(2, 11),
        portal: report.portal,
        field: report.field,
        selectorTried: report.selectorTried,
        reporterEmail: report.reporterEmail || "anonymous",
        submittedAt: Date.now(),
        status: "pending"
      };
      await pool.query(
        "INSERT INTO reports (id, portal, field, selector_tried, reporter_email, submitted_at, status) VALUES ($1, $2, $3, $4, $5, $6, $7)",
        [newReport.id, newReport.portal, newReport.field, newReport.selectorTried, newReport.reporterEmail, newReport.submittedAt, newReport.status]
      );
      return newReport;
    }

    const reports = loadReports();
    const newReport = {
      id: "rep_" + Math.random().toString(36).substring(2, 11),
      portal: report.portal,
      field: report.field,
      selectorTried: report.selectorTried,
      reporterEmail: report.reporterEmail || "anonymous",
      submittedAt: Date.now(),
      status: "pending"
    };
    reports.push(newReport);
    saveReports(reports);
    return newReport;
  },

  async getReports() {
    if (usePg) {
      const res = await pool.query("SELECT * FROM reports");
      return res.rows.map(r => ({
        id: r.id,
        portal: r.portal,
        field: r.field,
        selectorTried: r.selector_tried,
        reporterEmail: r.reporter_email,
        submittedAt: Number(r.submitted_at),
        status: r.status
      }));
    }

    return loadReports();
  },

  async updateReportStatus(reportId, status) {
    if (usePg) {
      const res = await pool.query(
        "UPDATE reports SET status = $1 WHERE id = $2 RETURNING *",
        [status, reportId]
      );
      if (res.rows.length === 0) return null;
      const r = res.rows[0];
      return {
        id: r.id,
        portal: r.portal,
        field: r.field,
        selectorTried: r.selector_tried,
        reporterEmail: r.reporter_email,
        submittedAt: Number(r.submitted_at),
        status: r.status
      };
    }

    const reports = loadReports();
    const report = reports.find(r => r.id === reportId);
    if (report) {
      report.status = status;
      saveReports(reports);
      return report;
    }
    return null;
  },

  async updateUserTier(userId, tier) {
    if (usePg) {
      const res = await pool.query("UPDATE users SET tier = $1 WHERE id = $2", [tier, userId]);
      return res.rowCount > 0;
    }

    const registry = loadRegistry();
    const user = registry.find(u => u.id === userId);
    if (user) {
      user.tier = tier;
      await saveRegistry(registry);
      return true;
    }
    return false;
  },

  async updateUserStatus(userId, status) {
    if (usePg) {
      const res = await pool.query("UPDATE users SET status = $1 WHERE id = $2", [status, userId]);
      return res.rowCount > 0;
    }

    const registry = loadRegistry();
    const user = registry.find(u => u.id === userId);
    if (user) {
      user.status = status;
      await saveRegistry(registry);
      return true;
    }
    return false;
  },

  async updateUserRole(userId, role) {
    if (usePg) {
      const res = await pool.query("UPDATE users SET role = $1 WHERE id = $2", [role, userId]);
      return res.rowCount > 0;
    }

    const registry = loadRegistry();
    const user = registry.find(u => u.id === userId);
    if (user) {
      user.role = role;
      await saveRegistry(registry);
      return true;
    }
    return false;
  },

  async resolveReport(reportId) {
    if (usePg) {
      const res = await pool.query("UPDATE reports SET status = 'resolved' WHERE id = $1", [reportId]);
      return res.rowCount > 0;
    }

    const reports = loadReports();
    const report = reports.find(r => r.id === reportId);
    if (report) {
      report.status = "resolved";
      saveReports(reports);
      return true;
    }
    return false;
  },

  async recordTelemetryHit(metric, count = 1) {
    if (usePg) {
      await pool.query(
        "INSERT INTO telemetry (metric_key, metric_value) VALUES ($1, $2) ON CONFLICT (metric_key) DO UPDATE SET metric_value = telemetry.metric_value + EXCLUDED.metric_value",
        [metric, count]
      );
      return;
    }

    const tel = loadTelemetry();
    tel[metric] = (tel[metric] || 0) + count;
    saveTelemetry(tel);
  },

  // Telemetry Stats
  async getStats() {
    if (usePg) {
      const [
        userAggRes,
        reportAggRes,
        telemetryRes,
        userdataRes
      ] = await Promise.all([
        pool.query(`
          SELECT
            COUNT(*)::int AS total_users,
            COUNT(*) FILTER (WHERE tier NOT IN ('paid', 'pro', 'operative', 'command'))::int AS free_users,
            COUNT(*) FILTER (WHERE tier IN ('paid', 'pro', 'operative', 'command'))::int AS paid_users
          FROM users
        `),
        pool.query(`
          SELECT
            COUNT(*)::int AS total_reports,
            COUNT(*) FILTER (WHERE status = 'pending')::int AS pending_reports
          FROM reports
        `),
        pool.query("SELECT metric_key, metric_value FROM telemetry"),
        pool.query("SELECT (profile IS NOT NULL) AS has_profile, applications FROM userdata")
      ]);

      const uAgg = userAggRes.rows[0] || {};
      const rAgg = reportAggRes.rows[0] || {};
      const tel = {};
      telemetryRes.rows.forEach(r => {
        tel[r.metric_key] = r.metric_value;
      });

      let totalApps = 0;
      let profilesCount = 0;
      userdataRes.rows.forEach(d => {
        if (d.has_profile) profilesCount++;
        let apps = [];
        try {
          apps = typeof d.applications === "string" ? (d.applications.trim() ? JSON.parse(d.applications) : []) : d.applications;
        } catch (e) {}
        if (Array.isArray(apps)) totalApps += apps.length;
      });

      return {
        totalUsers: Number(uAgg.total_users || 0),
        totalProfiles: profilesCount,
        totalApplications: totalApps,
        totalReports: Number(rAgg.total_reports || 0),
        pendingReports: Number(rAgg.pending_reports || 0),
        freeUsers: Number(uAgg.free_users || 0),
        paidUsers: Number(uAgg.paid_users || 0),
        pageViews: tel.pageViews || 0,
        apiRequests: tel.apiRequests || 0,
        atsScans: tel.atsScans || 0,
        resumeBuilds: tel.resumeBuilds || 0,
        coverLetters: tel.coverLetters || 0,
        autofillHits: tel.autofillHits || 0,
        extensionDownloads: tel.extensionDownloads || 0
      };
    }

    const registry = loadRegistry();
    const reports = loadReports();
    const tel = loadTelemetry();

    let totalApps = 0;
    let profilesCount = 0;
    let freeCount = 0;
    let paidCount = 0;

    registry.forEach(u => {
      const data = loadUserData(u.id);
      if (data.profile) profilesCount++;
      if (Array.isArray(data.applications)) totalApps += data.applications.length;
      if (u.tier === "paid" || u.tier === "pro" || u.tier === "operative" || u.tier === "command") {
        paidCount++;
      } else {
        freeCount++;
      }
    });

    return {
      totalUsers: registry.length,
      totalProfiles: profilesCount,
      totalApplications: totalApps,
      totalReports: reports.length,
      pendingReports: reports.filter(r => r.status === "pending").length,
      freeUsers: freeCount,
      paidUsers: paidCount,
      pageViews: tel.pageViews || 0,
      apiRequests: tel.apiRequests || 0,
      atsScans: tel.atsScans || 0,
      resumeBuilds: tel.resumeBuilds || 0,
      coverLetters: tel.coverLetters || 0,
      autofillHits: tel.autofillHits || 0,
      extensionDownloads: tel.extensionDownloads || 0
    };
  },

  // ── CMS Dynamic Site Configuration ──────────────────────────────
  async getCmsConfig() {
    const CMS_FILE = path.join(__dirname, "..", "database", "platform-cms.json");
    const defaultConfig = {
      hero: {
        tag: "MISSION-CLASS CAREER AUTOMATION",
        title: "APPLY EVERYWHERE. REPEAT NOTHING.",
        subtitle: "One master profile. 50+ job portals. Instant auto-fill, algorithmic ATS resume scoring, and targeted cover letter generator. Zero friction.",
        ctaText: "LAUNCH OPERATIVE CONSOLE",
        stats: {
          supportedPortals: "50+",
          timeSavedPct: "85%",
          atsPassRate: "92%"
        }
      },
      maintenance: {
        active: false,
        message: "Scheduled platform upgrade in progress. Check back shortly."
      },
      announcement: {
        active: false,
        text: "",
        link: ""
      }
    };
    try {
      if (fs.existsSync(CMS_FILE)) {
        const raw = fs.readFileSync(CMS_FILE, "utf-8");
        return Object.assign({}, defaultConfig, JSON.parse(raw));
      }
    } catch (e) {
      console.error("[DB] Error loading CMS config:", e);
    }
    return defaultConfig;
  },

  async saveCmsConfig(config) {
    const CMS_FILE = path.join(__dirname, "..", "database", "platform-cms.json");
    try {
      fs.writeFileSync(CMS_FILE, JSON.stringify(config, null, 2), "utf-8");
      return true;
    } catch (e) {
      console.error("[DB] Error saving CMS config:", e);
      return false;
    }
  },

  // ── Full Database Snapshot & Backup ──────────────────────────────
  async getDatabaseBackup() {
    const registry = loadRegistry();
    const reports = loadReports();
    const telemetry = loadTelemetry();
    const userDataDump = {};

    registry.forEach(u => {
      try {
        userDataDump[u.id] = loadUserData(u.id);
      } catch (e) {
        userDataDump[u.id] = null;
      }
    });

    const cms = await this.getCmsConfig();

    return {
      exportedAt: new Date().toISOString(),
      version: "2.0.0",
      registry: registry.map(u => sanitizeForBackup(u)),
      userData: sanitizeForBackup(userDataDump),
      reports,
      telemetry,
      cms
    };
  },

  // ── Transactional Payment, Webhook, Entitlement & Refund Repository ──
  isPgAvailable() {
    return usePg && Boolean(pool) && pgInitialized;
  },

  getPgInitError() {
    return pgInitError;
  },

  probePgHealth,
  schedulePgRecoveryProbe,
  async closeDatabase() {
    _pgClosing = true;
    clearPgRecoveryTimer();
    if (pool) await pool.end();
  },

  async pruneExpiredRevokedTokens(limit = 500) {
    if (!usePg || !pool) return 0;
    try {
      const res = await pool.query(
        `DELETE FROM revoked_tokens WHERE token_hash IN (
          SELECT token_hash FROM revoked_tokens WHERE expires_at < $1 ORDER BY expires_at ASC LIMIT $2
        )`,
        [Date.now(), Math.min(Math.max(1, Number(limit) || 500), 2000)]
      );
      return res.rowCount || 0;
    } catch {
      return 0;
    }
  },

  async recordRevokedToken(tokenHash, expiresAtMs) {
    if (!tokenHash || typeof tokenHash !== "string") return false;
    const now = Date.now();
    const exp = Number(expiresAtMs) || (now + 7 * 24 * 60 * 60 * 1000);
    if (_pgRevokedCache.size >= 10000) {
      for (const [k, v] of _pgRevokedCache.entries()) {
        if (v <= now) _pgRevokedCache.delete(k);
      }
      while (_pgRevokedCache.size >= 10000) {
        const oldest = _pgRevokedCache.keys().next().value;
        if (oldest === undefined) break;
        _pgRevokedCache.delete(oldest);
      }
    }
    _pgRevokedCache.set(tokenHash, exp);
    if (pool) {
      if (!usePg && process.env.NODE_ENV === "production") {
        return false;
      }
      try {
        await pool.query(
          `DELETE FROM revoked_tokens WHERE token_hash IN (
            SELECT token_hash FROM revoked_tokens WHERE expires_at < $1 ORDER BY expires_at ASC LIMIT 200
          )`,
          [now]
        );
        await pool.query(
          `INSERT INTO revoked_tokens (token_hash, expires_at, revoked_at)
           VALUES ($1, $2, $3)
           ON CONFLICT (token_hash) DO UPDATE SET expires_at = GREATEST(revoked_tokens.expires_at, EXCLUDED.expires_at)`,
          [tokenHash, exp, now]
        );
        return true;
      } catch (e) {
        pgInitError = sanitizePgErrorMessage(e);
        if (process.env.NODE_ENV === "production") usePg = false;
        schedulePgRecoveryProbe({ reason: "revocation_error" });
        return false;
      }
    }
    if (process.env.NODE_ENV === "production") return false;
    return true;
  },

  async issueExtensionDeviceSession({ id, accountId, installationId, origin, googleSessionId, issuedAt, accessHash, renewalHash }) {
    if (!usePg || !pool) throw new Error("Device session persistence unavailable");
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [accountId + ":" + googleSessionId]);
      const revoked = await client.query(
        "SELECT 1 FROM public.extension_revoked_google_sessions WHERE account_id=$1 AND google_session_id=$2",
        [accountId, googleSessionId]
      );
      if (revoked.rowCount) {
        await client.query("ROLLBACK");
        return null;
      }
      const user = await client.query(
        "SELECT id FROM users WHERE id=$1 AND status IS DISTINCT FROM 'suspended' AND COALESCE(session_revoked_at,0)<=$2 FOR UPDATE",
        [accountId, issuedAt]
      );
      if (!user.rowCount) {
        await client.query("ROLLBACK");
        return null;
      }
      await client.query(
        "DELETE FROM public.extension_device_sessions WHERE account_id=$1 AND installation_id=$2 AND extension_origin=$3",
        [accountId, installationId, origin]
      );
      const result = await client.query(
        `INSERT INTO public.extension_device_sessions
         (id,account_id,installation_id,extension_origin,google_session_id,issued_at_ms,expires_at,access_hash,access_expires_at,renewal_hash)
         VALUES ($1,$2,$3,$4,$5,$6,NOW()+INTERVAL '30 days',$7,NOW()+INTERVAL '10 minutes',$8)
         RETURNING access_expires_at`,
        [id, accountId, installationId, origin, googleSessionId, issuedAt, accessHash, renewalHash]
      );
      await client.query("COMMIT");
      return { accessExpiresAt: new Date(result.rows[0].access_expires_at).getTime() };
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  },

  async authenticateExtensionDevice(accessHash, origin) {
    if (!usePg || !pool) return null;
    const result = await pool.query(
      `SELECT u.id, u.email, u.name, u.tier, u.status FROM public.extension_device_sessions s
       JOIN users u ON u.id=s.account_id
       WHERE s.access_hash=$1 AND s.extension_origin=$2 AND s.revoked_at IS NULL
       AND s.access_expires_at>NOW() AND s.expires_at>NOW()
       AND u.status IS DISTINCT FROM 'suspended' AND COALESCE(u.session_revoked_at,0)<=s.issued_at_ms`,
      [accessHash, origin]
    );
    return result.rows[0] || null;
  },

  async rotateExtensionDeviceSession({ currentHash, installationId, origin, accessHash, renewalHash }) {
    if (!usePg || !pool) throw new Error("Device session persistence unavailable");
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      // Serialize renewals for this installation, including replay from concurrent requests.
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [origin + ":" + installationId]);
      const result = await client.query(
        `SELECT s.id, s.account_id, s.renewal_hash, u.email
         FROM public.extension_device_sessions s JOIN users u ON u.id=s.account_id
         WHERE s.installation_id=$2 AND s.extension_origin=$3
         AND s.revoked_at IS NULL AND s.expires_at>NOW()
         AND u.status IS DISTINCT FROM 'suspended' AND COALESCE(u.session_revoked_at,0)<=s.issued_at_ms
         AND (s.renewal_hash=$1 OR EXISTS (
           SELECT 1 FROM public.extension_device_renewal_history h WHERE h.session_id=s.id AND h.renewal_hash=$1
         )) FOR UPDATE OF s`,
        [currentHash, installationId, origin]
      );
      const row = result.rows[0];
      if (!row || row.renewal_hash !== currentHash) {
        if (row) await client.query("UPDATE public.extension_device_sessions SET revoked_at=NOW() WHERE id=$1", [row.id]);
        await client.query("COMMIT");
        return null;
      }
      await client.query(
        "INSERT INTO public.extension_device_renewal_history (renewal_hash,session_id) VALUES ($1,$2)",
        [currentHash, row.id]
      );
      const updated = await client.query(
        `UPDATE public.extension_device_sessions SET access_hash=$2, renewal_hash=$3,
         access_expires_at=LEAST(expires_at,NOW()+INTERVAL '10 minutes') WHERE id=$1 RETURNING access_expires_at`,
        [row.id, accessHash, renewalHash]
      );
      await client.query("COMMIT");
      return { accountId: row.account_id, email: row.email, accessExpiresAt: new Date(updated.rows[0].access_expires_at).getTime() };
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  },

  async revokeExtensionDeviceSession(hash, installationId, origin) {
    if (!usePg || !pool) throw new Error("Device session persistence unavailable");
    await pool.query(
      `UPDATE public.extension_device_sessions s SET revoked_at=NOW()
       WHERE s.installation_id=$2 AND s.extension_origin=$3
       AND (s.renewal_hash=$1 OR EXISTS (
         SELECT 1 FROM public.extension_device_renewal_history h WHERE h.session_id=s.id AND h.renewal_hash=$1
       ))`,
      [hash, installationId, origin]
    );
  },

  async revokeExtensionDeviceByAccessHash(accessHash) {
    if (!accessHash || typeof accessHash !== "string") return false;
    if (!usePg || !pool) {
      if (process.env.NODE_ENV === "production") {
        throw new Error("Device session persistence unavailable");
      }
      return false;
    }
    await pool.query(
      `UPDATE public.extension_device_sessions
       SET revoked_at=NOW()
       WHERE access_hash=$1 AND revoked_at IS NULL`,
      [accessHash]
    );
    return true;
  },

  async revokeExtensionDevicesForGoogleSession(accountId, sessionId) {
    if (!usePg || !pool) throw new Error("Device session persistence unavailable");
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [accountId + ":" + sessionId]);
      await client.query(
        "INSERT INTO public.extension_revoked_google_sessions (account_id,google_session_id) VALUES ($1,$2) ON CONFLICT DO NOTHING",
        [accountId, sessionId]
      );
      await client.query(
        "UPDATE public.extension_device_sessions SET revoked_at=NOW() WHERE account_id=$1 AND google_session_id=$2 AND revoked_at IS NULL",
        [accountId, sessionId]
      );
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  },

  async issueExtensionPairing(accountId, codeHash, sealed) {
    if (!usePg || !pool) throw new Error("Pairing persistence unavailable");
    await pool.query("DELETE FROM public.extension_pairing_sessions WHERE expires_at <= NOW()");
    const result = await pool.query(
      `INSERT INTO public.extension_pairing_sessions (account_id, code_hash, sealed_session, expires_at)
       VALUES ($1, $2, $3, NOW() + INTERVAL '2 minutes')
       ON CONFLICT (account_id) DO UPDATE SET code_hash = EXCLUDED.code_hash,
         sealed_session = EXCLUDED.sealed_session, expires_at = EXCLUDED.expires_at
       RETURNING expires_at`,
      [accountId, codeHash, sealed]
    );
    return new Date(result.rows[0].expires_at).getTime();
  },

  async consumeExtensionPairing(codeHash) {
    if (!usePg || !pool) throw new Error("Pairing persistence unavailable");
    const result = await pool.query(
      `DELETE FROM public.extension_pairing_sessions
       WHERE code_hash = $1 AND expires_at > NOW()
       RETURNING account_id, sealed_session`,
      [codeHash]
    );
    return result.rows[0] || null;
  },

  async checkDurableRateLimit(bucketKey, limit, windowMs) {
    if (!usePg || !pool || !bucketKey) return null;
    const now = Date.now();
    const nextReset = now + Number(windowMs || 60000);
    try {
      const res = await pool.query(
        `INSERT INTO security_rate_limits (bucket_key, hits, window_reset_at, updated_at)
         VALUES ($1, 1, $2, $3)
         ON CONFLICT (bucket_key) DO UPDATE SET
           hits = CASE WHEN security_rate_limits.window_reset_at <= $3 THEN 1 ELSE security_rate_limits.hits + 1 END,
           window_reset_at = CASE WHEN security_rate_limits.window_reset_at <= $3 THEN $2 ELSE security_rate_limits.window_reset_at END,
           updated_at = $3
         RETURNING hits, window_reset_at`,
        [String(bucketKey).slice(0, 250), nextReset, now]
      );
      if (Math.random() < 0.02) {
        pool.query(
          `DELETE FROM security_rate_limits WHERE bucket_key IN (
            SELECT bucket_key FROM security_rate_limits WHERE window_reset_at < $1 LIMIT 200
          )`,
          [now]
        ).catch(() => {});
      }
      const hits = Number(res.rows[0]?.hits || 0);
      return {
        limited: hits > Number(limit),
        hits,
        resetAt: Number(res.rows[0]?.window_reset_at || nextReset)
      };
    } catch {
      return null;
    }
  },

  async isTokenHashRevoked(tokenHash) {
    if (!tokenHash || typeof tokenHash !== "string") return false;
    const now = Date.now();
    if (_pgRevokedCache.has(tokenHash)) {
      const exp = _pgRevokedCache.get(tokenHash);
      if (exp > now) return true;
      _pgRevokedCache.delete(tokenHash);
    }
    if (_revokedTokensHydrated && _pgRevokedCache.size < 10000) {
      return false;
    }
    if (usePg && pool) {
      try {
        const res = await pool.query(
          "SELECT expires_at FROM revoked_tokens WHERE token_hash = $1 AND expires_at > $2 LIMIT 1",
          [tokenHash, now]
        );
        if (res.rows.length > 0) {
          _pgRevokedCache.set(tokenHash, Number(res.rows[0].expires_at));
          return true;
        }
        return false;
      } catch (e) {
        return false;
      }
    }
    return false;
  },

  async loadActiveRevokedTokens(limit = 10000) {
    if (usePg && pool) {
      try {
        const res = await pool.query(
          "SELECT token_hash, expires_at FROM revoked_tokens WHERE expires_at > $1 ORDER BY revoked_at DESC LIMIT $2",
          [Date.now(), Math.min(limit, 10000)]
        );
        return res.rows.map(r => ({ tokenHash: r.token_hash, expiresAt: Number(r.expires_at) }));
      } catch (e) {
        return [];
      }
    }
    return [];
  },

  assertPaymentPersistenceAvailable() {
    if (!this.isPgAvailable() && (process.env.NODE_ENV === "production" || process.env.REQUIRE_PG_FOR_PAYMENTS === "true")) {
      const err = new Error("PostgreSQL database is unavailable. Financial operations are disabled (fail-closed).");
      err.statusCode = 503;
      throw err;
    }
  },

  async withPaymentTransaction(fn) {
    this.assertPaymentPersistenceAvailable();

    if (usePg && pool) {
      let client = null;
      let connFailed = false;
      try {
        client = await pool.connect();
        await client.query("BEGIN");
        const tx = createPgPaymentTx(client);
        const result = await fn(tx);
        await client.query("COMMIT");
        return result;
      } catch (err) {
        const msg = String((err && err.message) || "");
        const code = String((err && err.code) || "");
        connFailed = /^(08|57P)/.test(code) || /ECONNREFUSED|ETIMEDOUT|Connection terminated|socket hang up/i.test(msg);
        if (client) {
          try { await client.query("ROLLBACK"); } catch (rbErr) {}
        }
        if (connFailed) {
          schedulePgRecoveryProbe({ immediate: true, reason: "tx_conn_error" });
        }
        throw err;
      } finally {
        if (client) {
          client.release(connFailed);
        }
      }
    }

    // Non-production serialized in-memory transaction with snapshot rollback
    return await runInMemoryTx(fn, this);
  },

  async getEntitlement(userId, environment = "live") {
    if (usePg && pool) {
      const res = await pool.query(
        "SELECT * FROM subscription_entitlements WHERE user_id = $1 AND environment = $2",
        [userId, environment]
      );
      if (res.rows.length === 0) return null;
      return mapPgEntitlement(res.rows[0]);
    }
    return memPaymentStore.entitlements.get(`${userId}:${environment}`) || null;
  },

  async getPendingOrdersByUser(userId, environment) {
    this.assertPaymentPersistenceAvailable();
    if (usePg && pool) {
      const res = await pool.query(
        "SELECT * FROM payment_orders WHERE user_id = $1 AND environment = $2 AND status IN ('created', 'attempted') ORDER BY created_at DESC LIMIT 10",
        [userId, environment]
      );
      return res.rows.map(mapPgOrder);
    }
    return Array.from(memPaymentStore.orders.values())
      .filter(o => o.userId === userId && o.environment === environment && (o.status === "created" || o.status === "attempted"))
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 10);
  },

  async getPaymentsByUser(userId) {
    if (usePg && pool) {
      const res = await pool.query("SELECT * FROM payments WHERE user_id = $1 ORDER BY created_at DESC LIMIT 20", [userId]);
      return res.rows.map(mapPgPayment);
    }
    return Array.from(memPaymentStore.payments.values())
      .filter(p => p.userId === userId)
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 20);
  },

  async resetInMemoryPaymentStoreForTests() {
    if (process.env.NODE_ENV === "production") return;
    memPaymentStore.orders.clear();
    memPaymentStore.payments.clear();
    memPaymentStore.webhooks.clear();
    memPaymentStore.entitlements.clear();
    memPaymentStore.refunds.clear();
    memPaymentStore.usageCounters.clear();
    memPaymentStore.usageOperations.clear();
    memPaymentStore.receipts.clear();
    memPaymentStore.adminAuditLogs.length = 0;
    memPaymentStore.analyticsEvents.length = 0;
  },

  // ── Usage Counters & Atomic Reservation/Finalization ──
  async getUsageCounters(userId, periodKey, environment = "live") {
    if (usePg && pool) {
      const res = await pool.query(
        "SELECT metric_key, used_count, reserved_count, updated_at FROM usage_counters WHERE user_id = $1 AND period_key = $2 AND environment = $3",
        [userId, periodKey, environment]
      );
      const map = {};
      for (const row of res.rows) {
        map[row.metric_key] = {
          used: Number(row.used_count || 0),
          reserved: Number(row.reserved_count || 0),
          updatedAt: Number(row.updated_at || 0)
        };
      }
      return map;
    }
    const map = {};
    const prefix = `${userId}:${periodKey}:${environment}:`;
    for (const [k, v] of memPaymentStore.usageCounters.entries()) {
      if (k.startsWith(prefix)) {
        const metricKey = k.slice(prefix.length);
        map[metricKey] = { used: v.usedCount, reserved: v.reservedCount, updatedAt: v.updatedAt };
      }
    }
    return map;
  },

  async reserveUsageOperation({ operationId, userId, periodKey, metricKey, environment = "live", limit, metadata = {}, ttlMs = 120000 }) {
    const now = Date.now();
    const expiresAt = now + ttlMs;

    if (usePg && pool) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        // Clean up expired reservations for this user/period/metric/environment
        const expRes = await client.query(
          "UPDATE usage_operations SET status = 'expired', updated_at = $1 WHERE user_id = $2 AND period_key = $3 AND metric_key = $4 AND environment = $5 AND status = 'reserved' AND expires_at <= $1 RETURNING operation_id",
          [now, userId, periodKey, metricKey, environment]
        );
        if (expRes.rows.length > 0) {
          await client.query(
            "UPDATE usage_counters SET reserved_count = GREATEST(0, reserved_count - $1), updated_at = $2 WHERE user_id = $3 AND period_key = $4 AND metric_key = $5 AND environment = $6",
            [expRes.rows.length, now, userId, periodKey, metricKey, environment]
          );
        }

        // Check idempotency / cross-account safety if operationId already exists
        const existingOp = await client.query(
          "SELECT * FROM usage_operations WHERE operation_id = $1 FOR UPDATE",
          [operationId]
        );
        if (existingOp.rows.length > 0) {
          const row = existingOp.rows[0];
          if (row.user_id !== userId) {
            await client.query("COMMIT");
            return { ok: false, reason: "CROSS_ACCOUNT_OPERATION" };
          }
          const cRes = await client.query(
            "SELECT used_count, reserved_count FROM usage_counters WHERE user_id = $1 AND period_key = $2 AND metric_key = $3 AND environment = $4",
            [userId, periodKey, metricKey, environment]
          );
          const ctr = cRes.rows[0] || { used_count: 0, reserved_count: 0 };
          await client.query("COMMIT");
          return {
            ok: row.status === "reserved" || row.status === "finalized",
            idempotent: true,
            operationId,
            status: row.status,
            used: Number(ctr.used_count || 0),
            reserved: Number(ctr.reserved_count || 0)
          };
        }

        await client.query(
          `INSERT INTO usage_counters (user_id, period_key, metric_key, environment, used_count, reserved_count, updated_at)
           VALUES ($1, $2, $3, $4, 0, 0, $5)
           ON CONFLICT (user_id, period_key, metric_key, environment) DO NOTHING`,
          [userId, periodKey, metricKey, environment, now]
        );
        const cRes = await client.query(
          "SELECT used_count, reserved_count FROM usage_counters WHERE user_id = $1 AND period_key = $2 AND metric_key = $3 AND environment = $4 FOR UPDATE",
          [userId, periodKey, metricKey, environment]
        );
        const used = Number(cRes.rows[0]?.used_count || 0);
        const reserved = Number(cRes.rows[0]?.reserved_count || 0);

        if (limit !== null && limit !== undefined && (used + reserved) >= limit) {
          await client.query("COMMIT");
          return { ok: false, reason: "QUOTA_EXCEEDED", used, reserved, limit };
        }

        await client.query(
          "UPDATE usage_counters SET reserved_count = reserved_count + 1, updated_at = $1 WHERE user_id = $2 AND period_key = $3 AND metric_key = $4 AND environment = $5",
          [now, userId, periodKey, metricKey, environment]
        );
        await client.query(
          `INSERT INTO usage_operations (operation_id, user_id, period_key, metric_key, environment, status, metadata, expires_at, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, 'reserved', $6, $7, $8, $8)`,
          [operationId, userId, periodKey, metricKey, environment, JSON.stringify(metadata || {}), expiresAt, now]
        );
        await client.query("COMMIT");
        return { ok: true, operationId, status: "reserved", used, reserved: reserved + 1, limit };
      } catch (err) {
        try { await client.query("ROLLBACK"); } catch (e) {}
        throw err;
      } finally {
        client.release();
      }
    }

    // In-memory serialized path via memTxQueue
    const run = async () => {
      const key = `${userId}:${periodKey}:${environment}:${metricKey}`;
      let ctr = memPaymentStore.usageCounters.get(key);
      if (!ctr) {
        ctr = { userId, periodKey, metricKey, environment, usedCount: 0, reservedCount: 0, updatedAt: now };
        memPaymentStore.usageCounters.set(key, ctr);
      }
      for (const op of memPaymentStore.usageOperations.values()) {
        if (op.userId === userId && op.periodKey === periodKey && op.metricKey === metricKey && op.environment === environment && op.status === "reserved" && op.expiresAt <= now) {
          op.status = "expired";
          op.updatedAt = now;
          ctr.reservedCount = Math.max(0, ctr.reservedCount - 1);
        }
      }
      const existing = memPaymentStore.usageOperations.get(operationId);
      if (existing) {
        if (existing.userId !== userId) {
          return { ok: false, reason: "CROSS_ACCOUNT_OPERATION" };
        }
        return {
          ok: existing.status === "reserved" || existing.status === "finalized",
          idempotent: true,
          operationId,
          status: existing.status,
          used: ctr.usedCount,
          reserved: ctr.reservedCount
        };
      }
      if (limit !== null && limit !== undefined && (ctr.usedCount + ctr.reservedCount) >= limit) {
        return { ok: false, reason: "QUOTA_EXCEEDED", used: ctr.usedCount, reserved: ctr.reservedCount, limit };
      }
      ctr.reservedCount += 1;
      ctr.updatedAt = now;
      memPaymentStore.usageOperations.set(operationId, {
        operationId, userId, periodKey, metricKey, environment, status: "reserved", metadata, expiresAt, createdAt: now, updatedAt: now
      });
      return { ok: true, operationId, status: "reserved", used: ctr.usedCount, reserved: ctr.reservedCount, limit };
    };
    const next = memTxQueue.then(run, run);
    memTxQueue = next.catch(() => {});
    return next;
  },

  async finalizeUsageOperation(operationId, userId) {
    const now = Date.now();
    if (usePg && pool) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const res = await client.query(
          "SELECT * FROM usage_operations WHERE operation_id = $1 FOR UPDATE",
          [operationId]
        );
        if (!res.rows.length) {
          await client.query("COMMIT");
          return { ok: false, error: "Operation not found" };
        }
        const op = res.rows[0];
        if (op.user_id !== userId) {
          await client.query("COMMIT");
          return { ok: false, forbidden: true, statusCode: 403, error: "Forbidden: operation belongs to another user" };
        }
        if (op.status === "finalized") {
          await client.query("COMMIT");
          return { ok: true, idempotent: true, status: "finalized" };
        }
        if (op.status === "released") {
          await client.query("COMMIT");
          return { ok: false, error: "Operation already released" };
        }
        await client.query(
          "UPDATE usage_operations SET status = 'finalized', updated_at = $1 WHERE operation_id = $2",
          [now, operationId]
        );
        if (op.status === "reserved") {
          await client.query(
            `UPDATE usage_counters
             SET used_count = used_count + 1,
                 reserved_count = GREATEST(0, reserved_count - 1),
                 updated_at = $1
             WHERE user_id = $2 AND period_key = $3 AND metric_key = $4 AND environment = $5`,
            [now, op.user_id, op.period_key, op.metric_key, op.environment || "live"]
          );
        } else {
          await client.query(
            `UPDATE usage_counters SET used_count = used_count + 1, updated_at = $1
             WHERE user_id = $2 AND period_key = $3 AND metric_key = $4 AND environment = $5`,
            [now, op.user_id, op.period_key, op.metric_key, op.environment || "live"]
          );
        }
        await client.query("COMMIT");
        return { ok: true, status: "finalized" };
      } catch (err) {
        try { await client.query("ROLLBACK"); } catch (e) {}
        throw err;
      } finally {
        client.release();
      }
    }

    const op = memPaymentStore.usageOperations.get(operationId);
    if (!op) return { ok: false, error: "Operation not found" };
    if (op.userId !== userId) return { ok: false, forbidden: true, statusCode: 403, error: "Forbidden: operation belongs to another user" };
    if (op.status === "finalized") return { ok: true, idempotent: true, status: "finalized" };
    if (op.status === "released") return { ok: false, error: "Operation already released" };
    const ctr = memPaymentStore.usageCounters.get(`${op.userId}:${op.periodKey}:${op.environment || "live"}:${op.metricKey}`);
    if (ctr) {
      if (op.status === "reserved") ctr.reservedCount = Math.max(0, ctr.reservedCount - 1);
      ctr.usedCount += 1;
      ctr.updatedAt = now;
    }
    op.status = "finalized";
    op.updatedAt = now;
    return { ok: true, status: "finalized" };
  },

  async releaseUsageOperation(operationId, userId) {
    const now = Date.now();
    if (usePg && pool) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const res = await client.query(
          "SELECT * FROM usage_operations WHERE operation_id = $1 FOR UPDATE",
          [operationId]
        );
        if (!res.rows.length) {
          await client.query("COMMIT");
          return { ok: false, error: "Operation not found" };
        }
        const op = res.rows[0];
        if (op.user_id !== userId) {
          await client.query("COMMIT");
          return { ok: false, forbidden: true, statusCode: 403, error: "Forbidden: operation belongs to another user" };
        }
        if (op.status === "released") {
          await client.query("COMMIT");
          return { ok: true, idempotent: true, status: "released" };
        }
        if (op.status === "finalized") {
          await client.query("COMMIT");
          return { ok: false, error: "Operation already finalized" };
        }
        await client.query(
          "UPDATE usage_operations SET status = 'released', updated_at = $1 WHERE operation_id = $2",
          [now, operationId]
        );
        if (op.status === "reserved") {
          await client.query(
            `UPDATE usage_counters SET reserved_count = GREATEST(0, reserved_count - 1), updated_at = $1
             WHERE user_id = $2 AND period_key = $3 AND metric_key = $4 AND environment = $5`,
            [now, op.user_id, op.period_key, op.metric_key, op.environment || "live"]
          );
        }
        await client.query("COMMIT");
        return { ok: true, status: "released" };
      } catch (err) {
        try { await client.query("ROLLBACK"); } catch (e) {}
        throw err;
      } finally {
        client.release();
      }
    }

    const op = memPaymentStore.usageOperations.get(operationId);
    if (!op) return { ok: false, error: "Operation not found" };
    if (op.userId !== userId) return { ok: false, forbidden: true, statusCode: 403, error: "Forbidden: operation belongs to another user" };
    if (op.status === "released") return { ok: true, idempotent: true, status: "released" };
    if (op.status === "finalized") return { ok: false, error: "Operation already finalized" };
    const ctr = memPaymentStore.usageCounters.get(`${op.userId}:${op.periodKey}:${op.environment || "live"}:${op.metricKey}`);
    if (ctr && op.status === "reserved") {
      ctr.reservedCount = Math.max(0, ctr.reservedCount - 1);
      ctr.updatedAt = now;
    }
    op.status = "released";
    op.updatedAt = now;
    return { ok: true, status: "released" };
  },

  // ── Receipts, Admin Audit Logs, Admin Queries & Funnel Analytics ──
  async getReceiptsByUser(userId, environment = null) {
    if (usePg && pool) {
      const q = environment
        ? "SELECT * FROM payment_receipts WHERE user_id = $1 AND environment = $2 ORDER BY created_at DESC LIMIT 50"
        : "SELECT * FROM payment_receipts WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50";
      const params = environment ? [userId, environment] : [userId];
      const res = await pool.query(q, params);
      return res.rows.map(mapPgReceipt);
    }
    return Array.from(memPaymentStore.receipts.values())
      .filter(r => r.userId === userId && (!environment || r.environment === environment))
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 50);
  },

  async getReceiptByPaymentIdForUser(razorpayPaymentId, userId, environment = null) {
    if (usePg && pool) {
      const q = environment
        ? "SELECT * FROM payment_receipts WHERE razorpay_payment_id = $1 AND user_id = $2 AND environment = $3 LIMIT 1"
        : "SELECT * FROM payment_receipts WHERE razorpay_payment_id = $1 AND user_id = $2 ORDER BY created_at DESC LIMIT 1";
      const params = environment ? [razorpayPaymentId, userId, environment] : [razorpayPaymentId, userId];
      const res = await pool.query(q, params);
      return res.rows.length ? mapPgReceipt(res.rows[0]) : null;
    }
    return Array.from(memPaymentStore.receipts.values()).find(
      r => r.razorpayPaymentId === razorpayPaymentId && r.userId === userId && (!environment || r.environment === environment)
    ) || null;
  },

  async markReceiptAnimationSeen(receiptId, userId) {
    const now = Date.now();
    if (usePg && pool) {
      const res = await pool.query(
        "UPDATE payment_receipts SET animation_seen_at = COALESCE(animation_seen_at, $1) WHERE receipt_id = $2 AND user_id = $3 RETURNING animation_seen_at",
        [now, receiptId, userId]
      );
      return res.rows.length ? Number(res.rows[0].animation_seen_at) : null;
    }
    const r = memPaymentStore.receipts.get(receiptId);
    if (!r || r.userId !== userId) return null;
    if (!r.animationSeenAt) r.animationSeenAt = now;
    return r.animationSeenAt;
  },

  async recordAdminAuditLog(entry) {
    const id = entry.id || `aud_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const row = {
      id,
      adminUserId: String(entry.adminUserId || "admin"),
      adminEmail: entry.adminEmail || null,
      action: String(entry.action || "unknown"),
      targetUserId: entry.targetUserId || null,
      environment: entry.environment || null,
      reason: entry.reason || null,
      metadata: entry.metadata || {},
      createdAt: entry.createdAt || Date.now()
    };
    if (usePg && pool) {
      await pool.query(
        `INSERT INTO admin_audit_logs (id, admin_user_id, admin_email, action, target_user_id, environment, reason, metadata, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [row.id, row.adminUserId, row.adminEmail, row.action, row.targetUserId, row.environment, row.reason, JSON.stringify(row.metadata), row.createdAt]
      );
      return row;
    }
    memPaymentStore.adminAuditLogs.unshift(row);
    if (memPaymentStore.adminAuditLogs.length > 500) memPaymentStore.adminAuditLogs.length = 500;
    return row;
  },

  async getAdminAuditLogs(limit = 50) {
    if (usePg && pool) {
      const res = await pool.query("SELECT * FROM admin_audit_logs ORDER BY created_at DESC LIMIT $1", [limit]);
      return res.rows.map(r => ({
        id: r.id,
        adminUserId: r.admin_user_id,
        adminEmail: r.admin_email,
        action: r.action,
        targetUserId: r.target_user_id,
        environment: r.environment,
        reason: r.reason,
        metadata: r.metadata || {},
        createdAt: Number(r.created_at)
      }));
    }
    return memPaymentStore.adminAuditLogs.slice(0, limit);
  },

  async recordAnalyticsEvent(evt) {
    const id = `evt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const row = {
      id,
      eventName: String(evt.eventName || "unknown").slice(0, 64),
      userId: evt.userId || null,
      environment: evt.environment || null,
      source: evt.source ? String(evt.source).slice(0, 64) : null,
      metadata: evt.metadata || {},
      createdAt: evt.createdAt || Date.now()
    };
    if (usePg && pool) {
      await pool.query(
        `INSERT INTO analytics_events (id, event_name, user_id, environment, source, metadata, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [row.id, row.eventName, row.userId, row.environment, row.source, JSON.stringify(row.metadata), row.createdAt]
      );
      return row;
    }
    memPaymentStore.analyticsEvents.unshift(row);
    if (memPaymentStore.analyticsEvents.length > 2000) memPaymentStore.analyticsEvents.length = 2000;
    return row;
  },

  async getAnalyticsSummary(environment = null) {
    const counts = {};
    if (usePg && pool) {
      const q = environment
        ? "SELECT event_name, COUNT(*)::int AS cnt FROM analytics_events WHERE environment = $1 GROUP BY event_name"
        : "SELECT event_name, COUNT(*)::int AS cnt FROM analytics_events GROUP BY event_name";
      const res = await pool.query(q, environment ? [environment] : []);
      for (const r of res.rows) counts[r.event_name] = Number(r.cnt || 0);
      return counts;
    }
    for (const e of memPaymentStore.analyticsEvents) {
      if (!environment || e.environment === environment) {
        counts[e.eventName] = (counts[e.eventName] || 0) + 1;
      }
    }
    return counts;
  },

  async getAdminPayments({ environment = null, limit = 100 } = {}) {
    if (usePg && pool) {
      const q = environment
        ? "SELECT * FROM payments WHERE environment = $1 ORDER BY created_at DESC LIMIT $2"
        : "SELECT * FROM payments ORDER BY created_at DESC LIMIT $1";
      const res = await pool.query(q, environment ? [environment, limit] : [limit]);
      return res.rows.map(mapPgPayment);
    }
    return Array.from(memPaymentStore.payments.values())
      .filter(p => !environment || p.environment === environment)
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, limit);
  },

  async getAdminWebhooks({ environment = null, limit = 100 } = {}) {
    if (usePg && pool) {
      const q = environment
        ? "SELECT * FROM webhook_events WHERE environment = $1 ORDER BY received_at DESC LIMIT $2"
        : "SELECT * FROM webhook_events ORDER BY received_at DESC LIMIT $1";
      const res = await pool.query(q, environment ? [environment, limit] : [limit]);
      return res.rows.map(mapPgWebhook);
    }
    return Array.from(memPaymentStore.webhooks.values())
      .filter(w => !environment || w.environment === environment)
      .sort((a, b) => b.receivedAt - a.receivedAt)
      .slice(0, limit);
  },

  async getAdminRefunds({ environment = null, limit = 100 } = {}) {
    if (usePg && pool) {
      const q = environment
        ? "SELECT * FROM refunds WHERE environment = $1 ORDER BY created_at DESC LIMIT $2"
        : "SELECT * FROM refunds ORDER BY created_at DESC LIMIT $1";
      const res = await pool.query(q, environment ? [environment, limit] : [limit]);
      return res.rows.map(mapPgRefund);
    }
    return Array.from(memPaymentStore.refunds.values())
      .filter(r => !environment || r.environment === environment)
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, limit);
  },

  // ── Help & Feedback Repository ────────────────────────────────────
  async createFeedback(fb) {
    const now = Date.now();
    const row = {
      id: fb.id || `fb_${now}_${Math.random().toString(36).slice(2, 8)}`,
      userId: fb.userId || null,
      reporterName: fb.reporterName || "",
      reporterEmail: fb.reporterEmail || "",
      category: String(fb.category || "other"),
      subject: String(fb.subject || ""),
      message: String(fb.message || ""),
      pageUrl: fb.pageUrl || "",
      screenshots: Array.isArray(fb.screenshots) ? fb.screenshots : [],
      metadata: fb.metadata && typeof fb.metadata === "object" ? fb.metadata : {},
      status: "new",
      adminNotes: "",
      resolvedAt: null,
      createdAt: now,
      updatedAt: now
    };
    if (usePg && pool) {
      await pool.query(
        `INSERT INTO feedbacks (id, user_id, reporter_name, reporter_email, category, subject, message, page_url, screenshots, metadata, status, admin_notes, resolved_at, created_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
        [
          row.id, row.userId, row.reporterName, row.reporterEmail, row.category,
          row.subject, row.message, row.pageUrl, JSON.stringify(row.screenshots),
          JSON.stringify(row.metadata), row.status, row.adminNotes, row.resolvedAt,
          row.createdAt, row.updatedAt
        ]
      );
      return row;
    }
    const list = loadFeedbacksFile();
    list.unshift(row);
    await saveFeedbacksFile(list);
    return row;
  },

  async getFeedbacks({ category = null, status = null, fromMs = null, toMs = null, hasScreenshots = null, q = null, sort = "newest", limit = 200 } = {}) {
    let rows = [];
    if (usePg && pool) {
      const res = await pool.query("SELECT * FROM feedbacks ORDER BY created_at DESC LIMIT 500");
      rows = res.rows.map(mapPgFeedback);
    } else {
      rows = loadFeedbacksFile();
    }

    const summary = {
      total: rows.length,
      newCount: rows.filter(r => r.status === "new").length,
      inReviewCount: rows.filter(r => r.status === "in_review").length,
      resolvedCount: rows.filter(r => r.status === "resolved").length,
      archivedCount: rows.filter(r => r.status === "archived").length,
      withScreenshotsCount: rows.filter(r => Array.isArray(r.screenshots) && r.screenshots.length > 0).length
    };

    const queryLower = q ? String(q).trim().toLowerCase() : "";
    let filtered = rows.filter(r => {
      if (category && category !== "all" && r.category !== category) return false;
      if (status && status !== "all" && r.status !== status) return false;
      if (fromMs !== null && Number.isFinite(fromMs) && r.createdAt < fromMs) return false;
      if (toMs !== null && Number.isFinite(toMs) && r.createdAt > toMs) return false;
      if (hasScreenshots === true && (!Array.isArray(r.screenshots) || r.screenshots.length === 0)) return false;
      if (queryLower) {
        const hay = `${r.id} ${r.subject} ${r.message} ${r.reporterEmail} ${r.reporterName} ${r.category}`.toLowerCase();
        if (!hay.includes(queryLower)) return false;
      }
      return true;
    });

    filtered.sort((a, b) => sort === "oldest" ? (a.createdAt - b.createdAt) : (b.createdAt - a.createdAt));
    return { summary, feedbacks: filtered.slice(0, limit) };
  },

  async updateFeedback(id, { status = null, adminNotes = null } = {}) {
    const now = Date.now();
    if (usePg && pool) {
      const existing = await pool.query("SELECT * FROM feedbacks WHERE id = $1", [id]);
      if (!existing.rows.length) return null;
      const cur = mapPgFeedback(existing.rows[0]);
      const nextStatus = status || cur.status;
      const nextNotes = adminNotes !== null ? String(adminNotes) : cur.adminNotes;
      const resolvedAt = nextStatus === "resolved" ? (cur.resolvedAt || now) : (nextStatus === "new" ? null : cur.resolvedAt);
      await pool.query(
        "UPDATE feedbacks SET status = $1, admin_notes = $2, resolved_at = $3, updated_at = $4 WHERE id = $5",
        [nextStatus, nextNotes, resolvedAt, now, id]
      );
      return { ...cur, status: nextStatus, adminNotes: nextNotes, resolvedAt, updatedAt: now };
    }
    const list = loadFeedbacksFile();
    const idx = list.findIndex(f => f.id === id);
    if (idx === -1) return null;
    const cur = list[idx];
    const nextStatus = status || cur.status;
    const nextNotes = adminNotes !== null ? String(adminNotes) : cur.adminNotes;
    const resolvedAt = nextStatus === "resolved" ? (cur.resolvedAt || now) : (nextStatus === "new" ? null : cur.resolvedAt);
    list[idx] = { ...cur, status: nextStatus, adminNotes: nextNotes, resolvedAt, updatedAt: now };
    await saveFeedbacksFile(list);
    return list[idx];
  },

  // ── Admin Console Persistent Configuration, Portals, Security, Email & BI ──
  getPoolStats() {
    if (usePg && pool) {
      return {
        pgActive: true,
        totalCount: pool.totalCount,
        idleCount: pool.idleCount,
        waitingCount: pool.waitingCount
      };
    }
    return { pgActive: false, totalCount: 0, idleCount: 0, waitingCount: 0 };
  },

  async getPlatformConfig(key) {
    if (usePg && pool) {
      const res = await pool.query("SELECT value, updated_by, updated_at FROM platform_config WHERE key = $1", [key]);
      if (!res.rows.length) return null;
      return { value: res.rows[0].value, updatedBy: res.rows[0].updated_by || null, updatedAt: Number(res.rows[0].updated_at) };
    }
    if (!memPaymentStore.platformConfigs) memPaymentStore.platformConfigs = new Map();
    return memPaymentStore.platformConfigs.get(key) || null;
  },

  async savePlatformConfig(key, value, adminUserId = "system", reason = "") {
    const now = Date.now();
    const revId = `cfg_${now}_${Math.random().toString(36).slice(2, 7)}`;
    if (usePg && pool) {
      await pool.query(
        `INSERT INTO platform_config (key, value, updated_by, updated_at)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = EXCLUDED.updated_at`,
        [key, JSON.stringify(value), adminUserId, now]
      );
      await pool.query(
        `INSERT INTO platform_config_revisions (id, config_key, value, updated_by, reason, created_at)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [revId, key, JSON.stringify(value), adminUserId, String(reason || "").slice(0, 500), now]
      );
      return { key, value, updatedBy: adminUserId, updatedAt: now };
    }
    if (!memPaymentStore.platformConfigs) memPaymentStore.platformConfigs = new Map();
    if (!memPaymentStore.platformConfigRevisions) memPaymentStore.platformConfigRevisions = [];
    const entry = { value, updatedBy: adminUserId, updatedAt: now };
    memPaymentStore.platformConfigs.set(key, entry);
    memPaymentStore.platformConfigRevisions.unshift({ id: revId, configKey: key, value, updatedBy: adminUserId, reason, createdAt: now });
    if (memPaymentStore.platformConfigRevisions.length > 200) memPaymentStore.platformConfigRevisions.length = 200;
    return { key, ...entry };
  },

  async getPlatformConfigRevisions(key, limit = 20) {
    if (usePg && pool) {
      const res = await pool.query(
        "SELECT * FROM platform_config_revisions WHERE config_key = $1 ORDER BY created_at DESC LIMIT $2",
        [key, limit]
      );
      return res.rows.map(r => ({
        id: r.id,
        configKey: r.config_key,
        value: r.value,
        updatedBy: r.updated_by,
        reason: r.reason || "",
        createdAt: Number(r.created_at)
      }));
    }
    const list = memPaymentStore.platformConfigRevisions || [];
    return list.filter(r => r.configKey === key).slice(0, limit);
  },

  async getPortalConfigs() {
    if (usePg && pool) {
      const res = await pool.query("SELECT * FROM portal_configs ORDER BY tier ASC, name ASC");
      return res.rows.map(r => ({
        portalKey: r.portal_key,
        name: r.name,
        domain: r.domain,
        urlPattern: r.url_pattern,
        tier: Number(r.tier || 2),
        enabled: Boolean(r.enabled),
        draftFields: r.draft_fields || null,
        publishedFields: r.published_fields || {},
        version: Number(r.version || 1),
        compatibilityStatus: r.compatibility_status || "unverified",
        lastVerifiedAt: r.last_verified_at ? Number(r.last_verified_at) : null,
        failureCount: Number(r.failure_count || 0),
        updatedBy: r.updated_by || null,
        updatedAt: Number(r.updated_at)
      }));
    }
    if (!memPaymentStore.portalConfigs) memPaymentStore.portalConfigs = new Map();
    return Array.from(memPaymentStore.portalConfigs.values());
  },

  async savePortalConfigDraft(portalKey, data, adminUserId = "admin") {
    const now = Date.now();
    if (usePg && pool) {
      const existing = await pool.query("SELECT * FROM portal_configs WHERE portal_key = $1", [portalKey]);
      if (!existing.rows.length) {
        await pool.query(
          `INSERT INTO portal_configs (portal_key, name, domain, url_pattern, tier, enabled, draft_fields, published_fields, version, compatibility_status, updated_by, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 1, $9, $10, $11)`,
          [
            portalKey, data.name, data.domain, data.urlPattern, Number(data.tier || 2),
            data.enabled !== false, JSON.stringify(data.fields || {}), JSON.stringify(data.publishedFields || data.fields || {}),
            data.compatibilityStatus || "draft", adminUserId, now
          ]
        );
      } else {
        await pool.query(
          `UPDATE portal_configs
           SET name = COALESCE($2, name),
               domain = COALESCE($3, domain),
               url_pattern = COALESCE($4, url_pattern),
               tier = COALESCE($5, tier),
               enabled = COALESCE($6, enabled),
               draft_fields = $7,
               compatibility_status = COALESCE($8, compatibility_status),
               updated_by = $9,
               updated_at = $10
           WHERE portal_key = $1`,
          [
            portalKey, data.name || null, data.domain || null, data.urlPattern || null,
            data.tier ? Number(data.tier) : null, typeof data.enabled === "boolean" ? data.enabled : null,
            JSON.stringify(data.fields || {}), data.compatibilityStatus || null, adminUserId, now
          ]
        );
      }
      const out = await pool.query("SELECT * FROM portal_configs WHERE portal_key = $1", [portalKey]);
      const r = out.rows[0];
      return {
        portalKey: r.portal_key, name: r.name, domain: r.domain, urlPattern: r.url_pattern,
        tier: Number(r.tier), enabled: Boolean(r.enabled), draftFields: r.draft_fields,
        publishedFields: r.published_fields, version: Number(r.version),
        compatibilityStatus: r.compatibility_status, lastVerifiedAt: r.last_verified_at ? Number(r.last_verified_at) : null,
        failureCount: Number(r.failure_count || 0), updatedBy: r.updated_by, updatedAt: Number(r.updated_at)
      };
    }
    if (!memPaymentStore.portalConfigs) memPaymentStore.portalConfigs = new Map();
    const cur = memPaymentStore.portalConfigs.get(portalKey) || { version: 1, failureCount: 0, publishedFields: {} };
    const next = {
      ...cur,
      portalKey,
      name: data.name || cur.name || portalKey,
      domain: data.domain || cur.domain || "",
      urlPattern: data.urlPattern || cur.urlPattern || "",
      tier: Number(data.tier || cur.tier || 2),
      enabled: typeof data.enabled === "boolean" ? data.enabled : (cur.enabled !== false),
      draftFields: data.fields || cur.draftFields || {},
      publishedFields: cur.publishedFields || data.publishedFields || {},
      compatibilityStatus: data.compatibilityStatus || cur.compatibilityStatus || "draft",
      updatedBy: adminUserId,
      updatedAt: now
    };
    memPaymentStore.portalConfigs.set(portalKey, next);
    return next;
  },

  async publishPortalConfig(portalKey, adminUserId = "admin", note = "") {
    const now = Date.now();
    const revId = `prev_${now}_${Math.random().toString(36).slice(2, 7)}`;
    if (usePg && pool) {
      const existing = await pool.query("SELECT * FROM portal_configs WHERE portal_key = $1", [portalKey]);
      if (!existing.rows.length) return null;
      const cur = existing.rows[0];
      const fieldsToPublish = cur.draft_fields || cur.published_fields || {};
      const nextVersion = Number(cur.version || 0) + 1;
      await pool.query(
        `UPDATE portal_configs
         SET published_fields = $2, draft_fields = NULL, version = $3, compatibility_status = 'verified', last_verified_at = $4, updated_by = $5, updated_at = $4
         WHERE portal_key = $1`,
        [portalKey, JSON.stringify(fieldsToPublish), nextVersion, now, adminUserId]
      );
      await pool.query(
        `INSERT INTO portal_config_revisions (id, portal_key, version, fields, updated_by, note, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [revId, portalKey, nextVersion, JSON.stringify(fieldsToPublish), adminUserId, String(note || "Published").slice(0, 300), now]
      );
      const out = await pool.query("SELECT * FROM portal_configs WHERE portal_key = $1", [portalKey]);
      const r = out.rows[0];
      return {
        portalKey: r.portal_key, name: r.name, domain: r.domain, urlPattern: r.url_pattern,
        tier: Number(r.tier), enabled: Boolean(r.enabled), draftFields: r.draft_fields,
        publishedFields: r.published_fields, version: Number(r.version),
        compatibilityStatus: r.compatibility_status, lastVerifiedAt: Number(r.last_verified_at),
        failureCount: Number(r.failure_count || 0), updatedBy: r.updated_by, updatedAt: Number(r.updated_at)
      };
    }
    if (!memPaymentStore.portalConfigs) memPaymentStore.portalConfigs = new Map();
    if (!memPaymentStore.portalConfigRevisions) memPaymentStore.portalConfigRevisions = [];
    const cur = memPaymentStore.portalConfigs.get(portalKey);
    if (!cur) return null;
    const fieldsToPublish = cur.draftFields || cur.publishedFields || {};
    const nextVersion = Number(cur.version || 0) + 1;
    const next = {
      ...cur,
      publishedFields: fieldsToPublish,
      draftFields: null,
      version: nextVersion,
      compatibilityStatus: "verified",
      lastVerifiedAt: now,
      updatedBy: adminUserId,
      updatedAt: now
    };
    memPaymentStore.portalConfigs.set(portalKey, next);
    memPaymentStore.portalConfigRevisions.unshift({ id: revId, portalKey, version: nextVersion, fields: fieldsToPublish, updatedBy: adminUserId, note, createdAt: now });
    return next;
  },

  async rollbackPortalConfig(portalKey, targetVersion, adminUserId = "admin") {
    const now = Date.now();
    if (usePg && pool) {
      const revRes = await pool.query(
        "SELECT * FROM portal_config_revisions WHERE portal_key = $1 AND version = $2",
        [portalKey, Number(targetVersion)]
      );
      if (!revRes.rows.length) return null;
      const rev = revRes.rows[0];
      const curRes = await pool.query("SELECT version FROM portal_configs WHERE portal_key = $1", [portalKey]);
      const nextVer = (curRes.rows.length ? Number(curRes.rows[0].version) : Number(targetVersion)) + 1;
      await pool.query(
        `UPDATE portal_configs SET published_fields = $2, draft_fields = NULL, version = $3, updated_by = $4, updated_at = $5 WHERE portal_key = $1`,
        [portalKey, JSON.stringify(rev.fields), nextVer, adminUserId, now]
      );
      const revId = `prev_${now}_${Math.random().toString(36).slice(2, 7)}`;
      await pool.query(
        `INSERT INTO portal_config_revisions (id, portal_key, version, fields, updated_by, note, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [revId, portalKey, nextVer, JSON.stringify(rev.fields), adminUserId, `Rollback to v${targetVersion}`, now]
      );
      return { portalKey, version: nextVer, fields: rev.fields };
    }
    const revs = memPaymentStore.portalConfigRevisions || [];
    const rev = revs.find(r => r.portalKey === portalKey && Number(r.version) === Number(targetVersion));
    if (!rev) return null;
    const cur = memPaymentStore.portalConfigs?.get(portalKey);
    if (!cur) return null;
    const nextVer = Number(cur.version || 1) + 1;
    cur.publishedFields = rev.fields;
    cur.draftFields = null;
    cur.version = nextVer;
    cur.updatedBy = adminUserId;
    cur.updatedAt = now;
    return { portalKey, version: nextVer, fields: rev.fields };
  },

  async getPortalConfigRevisions(portalKey, limit = 20) {
    if (usePg && pool) {
      const res = await pool.query(
        "SELECT * FROM portal_config_revisions WHERE portal_key = $1 ORDER BY version DESC LIMIT $2",
        [portalKey, limit]
      );
      return res.rows.map(r => ({
        id: r.id, portalKey: r.portal_key, version: Number(r.version), fields: r.fields,
        updatedBy: r.updated_by, note: r.note || "", createdAt: Number(r.created_at)
      }));
    }
    return (memPaymentStore.portalConfigRevisions || []).filter(r => r.portalKey === portalKey).slice(0, limit);
  },

  async recordSecurityEvent(evt) {
    const now = Date.now();
    const id = `sec_${now}_${Math.random().toString(36).slice(2, 7)}`;
    const row = {
      id,
      eventType: String(evt.eventType || "security_event").slice(0, 64),
      severity: ["info", "warning", "high", "critical"].includes(evt.severity) ? evt.severity : "info",
      actorId: evt.actorId ? String(evt.actorId).slice(0, 128) : null,
      targetId: evt.targetId ? String(evt.targetId).slice(0, 128) : null,
      ipHash: evt.ipHash ? String(evt.ipHash).slice(0, 64) : null,
      summary: String(evt.summary || "").slice(0, 500),
      metadata: evt.metadata || {},
      createdAt: now
    };
    if (usePg && pool) {
      await pool.query(
        `INSERT INTO security_events (id, event_type, severity, actor_id, target_id, ip_hash, summary, metadata, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [row.id, row.eventType, row.severity, row.actorId, row.targetId, row.ipHash, row.summary, JSON.stringify(row.metadata), row.createdAt]
      ).catch(() => {});
      return row;
    }
    if (!memPaymentStore.securityEvents) memPaymentStore.securityEvents = [];
    memPaymentStore.securityEvents.unshift(row);
    if (memPaymentStore.securityEvents.length > 500) memPaymentStore.securityEvents.length = 500;
    return row;
  },

  async getSecurityEvents({ eventType = null, limit = 100 } = {}) {
    if (usePg && pool) {
      const q = eventType
        ? "SELECT * FROM security_events WHERE event_type = $1 ORDER BY created_at DESC LIMIT $2"
        : "SELECT * FROM security_events ORDER BY created_at DESC LIMIT $1";
      const res = await pool.query(q, eventType ? [eventType, limit] : [limit]);
      return res.rows.map(r => ({
        id: r.id, eventType: r.event_type, severity: r.severity, actorId: r.actor_id,
        targetId: r.target_id, ipHash: r.ip_hash, summary: r.summary, metadata: r.metadata || {}, createdAt: Number(r.created_at)
      }));
    }
    const list = memPaymentStore.securityEvents || [];
    return (eventType ? list.filter(e => e.eventType === eventType) : list).slice(0, limit);
  },

  async recordEmailAttempt(rec) {
    const now = rec.createdAt || Date.now();
    const id = rec.id || `eml_${now}_${Math.random().toString(36).slice(2, 7)}`;
    if (usePg && pool) {
      await pool.query(
        `INSERT INTO email_attempts (id, recipient_masked, template, status, provider, idempotency_key, error_message, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [id, rec.recipientMasked || "", rec.template || "generic", rec.status || "unknown", rec.provider || "disabled", rec.idempotencyKey || null, rec.errorMessage || null, now]
      ).catch(() => {});
    }
    return { id, ...rec, createdAt: now };
  },

  async getEmailAttempts(limit = 50) {
    if (usePg && pool) {
      const res = await pool.query("SELECT * FROM email_attempts ORDER BY created_at DESC LIMIT $1", [limit]);
      return res.rows.map(r => ({
        id: r.id, recipientMasked: r.recipient_masked, template: r.template, status: r.status,
        provider: r.provider, idempotencyKey: r.idempotency_key, errorMessage: r.error_message, createdAt: Number(r.created_at)
      }));
    }
    return [];
  },

  async revokeUserSessions(userId, disconnectExtension = false) {
    const now = Date.now();
    if (usePg && pool) {
      const sql = disconnectExtension
        ? "UPDATE users SET session_revoked_at = $1, passcode_hash = NULL, extension_connected_at = NULL WHERE id = $2"
        : "UPDATE users SET session_revoked_at = $1 WHERE id = $2";
      const res = await pool.query(sql, [now, userId]);
      return res.rowCount > 0;
    }
    const registry = loadRegistry();
    const user = registry.find(u => u.id === userId);
    if (!user) return false;
    user.sessionRevokedAt = now;
    if (disconnectExtension) {
      user.passcodeHash = null;
      user.extensionConnectedAt = null;
    }
    saveRegistry(registry);
    return true;
  },

  async updateUserAdminNotes(userId, notes) {
    const clean = String(notes || "").slice(0, 2000);
    if (usePg && pool) {
      const res = await pool.query("UPDATE users SET admin_notes = $1 WHERE id = $2", [clean, userId]);
      return res.rowCount > 0;
    }
    const registry = loadRegistry();
    const user = registry.find(u => u.id === userId);
    if (!user) return false;
    user.adminNotes = clean;
    saveRegistry(registry);
    return true;
  },

  async touchUserActivity(userId, { authMethod = null, extensionVersion = null, extensionBrowser = null } = {}) {
    if (!userId) return;
    const now = Date.now();
    if (usePg && pool) {
      await pool.query(
        `UPDATE users
         SET last_active_at = $1,
             auth_method = COALESCE($2, auth_method),
             extension_version = COALESCE($3, extension_version),
             extension_browser = COALESCE($4, extension_browser),
             extension_connected_at = CASE WHEN $3 IS NOT NULL THEN $1 ELSE extension_connected_at END
         WHERE id = $5`,
        [now, authMethod, extensionVersion, extensionBrowser, userId]
      ).catch(() => {});
      return;
    }
    const registry = loadRegistry();
    const u = registry.find(x => x.id === userId);
    if (u) {
      u.lastActiveAt = now;
      if (authMethod) u.authMethod = authMethod;
      if (extensionVersion) {
        u.extensionVersion = extensionVersion;
        u.extensionConnectedAt = now;
      }
      if (extensionBrowser) u.extensionBrowser = extensionBrowser;
      saveRegistry(registry);
    }
  },

  async getUsersPaginated({ q = "", status = "all", tier = "all", role = "all", sortBy = "createdAt", sortDir = "desc", page = 1, pageSize = 25, environment = "live" } = {}) {
    const maskEmailOp = (em) => {
      if (!em || typeof em !== "string" || !em.includes("@")) return "";
      const [u, d] = em.split("@");
      return (u.length > 2 ? u[0] + "***" + u[u.length - 1] : u[0] + "***") + "@" + d;
    };
    const safePage = Math.max(1, Number(page) || 1);
    const safeSize = Math.min(100, Math.max(1, Number(pageSize) || 25));
    let rows = [];

    if (usePg && pool) {
      const res = await pool.query(`
        SELECT u.id, u.email, u.name, ud.profile->>'fullName' AS profile_name,
               u.role, u.tier, u.status, u.created_at, u.last_sync,
               u.last_active_at, u.auth_method, u.extension_version, u.extension_browser, u.extension_connected_at,
               u.admin_notes, u.session_revoked_at,
               se.status AS ent_status, se.expires_at AS ent_expires_at, se.source_payment_id AS ent_source,
               la.terms_version AS legal_terms_ver, la.analytics_opt_in AS consent_analytics,
               (SELECT COALESCE(SUM(used_count), 0)::int FROM usage_counters uc WHERE uc.user_id = u.id AND uc.environment = $1) AS total_quota_used
        FROM users u
        LEFT JOIN userdata ud ON ud.user_id = u.id
        LEFT JOIN subscription_entitlements se ON se.user_id = u.id AND se.environment = $1
        LEFT JOIN LATERAL (
          SELECT terms_version, analytics_opt_in FROM user_legal_acceptances WHERE user_id = u.id ORDER BY accepted_at DESC LIMIT 1
        ) la ON TRUE
      `, [environment]);
      rows = res.rows.map(r => {
        const now = Date.now();
        const entActive = r.ent_status === "active" && (!r.ent_expires_at || Number(r.ent_expires_at) > now);
        const effectiveTier = entActive ? "pro" : "free";
        const displayName = (r.name && String(r.name).trim()) || (r.profile_name && String(r.profile_name).trim()) || "";
        return {
          id: r.id,
          name: displayName,
          email: r.email || "",
          emailMasked: maskEmailOp(r.email),
          nameMasked: displayName ? displayName.slice(0, 1) + "***" : "",
          role: r.role || "user",
          tier: effectiveTier,
          entitlementStatus: r.ent_status || "inactive",
          entitlementExpiresAt: r.ent_expires_at ? Number(r.ent_expires_at) : null,
          entitlementSource: r.ent_source ? (String(r.ent_source).startsWith("admin_grant_") ? "admin_grant" : "razorpay") : "none",
          status: r.status || "active",
          createdAt: Number(r.created_at || 0),
          lastActiveAt: Number(r.last_active_at || r.last_sync || r.created_at || 0),
          authMethod: r.auth_method || "google",
          extensionVersion: r.extension_version || "",
          extensionBrowser: r.extension_browser || "",
          extensionConnectedAt: Number(r.extension_connected_at || 0),
          legalTermsVersion: r.legal_terms_ver || null,
          analyticsOptIn: Boolean(r.consent_analytics),
          quotaUsed: Number(r.total_quota_used || 0),
          adminNotes: r.admin_notes || ""
        };
      });
    } else {
      const registry = loadRegistry();
      rows = registry.map(u => ({
        id: u.id,
        emailMasked: maskEmailOp(u.email),
        nameMasked: u.name ? String(u.name).slice(0, 1) + "***" : "",
        role: u.role || "user",
        tier: u.tier === "pro" || u.tier === "paid" ? "pro" : "free",
        entitlementStatus: u.tier === "pro" || u.tier === "paid" ? "active" : "inactive",
        entitlementExpiresAt: null,
        entitlementSource: "none",
        status: u.status || "active",
        createdAt: Number(u.createdAt || 0),
        lastActiveAt: Number(u.lastActiveAt || u.lastSync || u.createdAt || 0),
        authMethod: u.authMethod || "google",
        extensionVersion: u.extensionVersion || "",
        extensionBrowser: u.extensionBrowser || "",
        extensionConnectedAt: Number(u.extensionConnectedAt || 0),
        legalTermsVersion: null,
        analyticsOptIn: false,
        quotaUsed: 0,
        adminNotes: u.adminNotes || ""
      }));
    }

    const qLower = String(q || "").trim().toLowerCase();
    const filtered = rows.filter(r => {
      if (status !== "all" && r.status !== status) return false;
      if (tier !== "all" && r.tier !== tier) return false;
      if (role !== "all" && r.role !== role) return false;
      if (qLower) {
        const hay = `${r.id} ${r.name || ""} ${r.emailMasked || ""}`.toLowerCase();
        if (!hay.includes(qLower)) return false;
      }
      return true;
    });

    const dir = sortDir === "asc" ? 1 : -1;
    filtered.sort((a, b) => {
      const av = sortBy === "lastActiveAt" ? a.lastActiveAt : (sortBy === "quotaUsed" ? a.quotaUsed : a.createdAt);
      const bv = sortBy === "lastActiveAt" ? b.lastActiveAt : (sortBy === "quotaUsed" ? b.quotaUsed : b.createdAt);
      return (av - bv) * dir;
    });

    const total = filtered.length;
    const start = (safePage - 1) * safeSize;
    return {
      total,
      page: safePage,
      pageSize: safeSize,
      totalPages: Math.max(1, Math.ceil(total / safeSize)),
      counts: {
        pro: filtered.filter(row => row.tier === "pro").length,
        suspended: filtered.filter(row => row.status === "suspended").length
      },
      users: filtered.slice(start, start + safeSize)
    };
  },

  async getExecutiveMetrics({ fromMs = null, toMs = null, environment = "live" } = {}) {
    const now = Date.now();
    const dayStart = now - 24 * 60 * 60 * 1000;
    const weekStart = now - 7 * 24 * 60 * 60 * 1000;
    const monthStart = now - 30 * 24 * 60 * 60 * 1000;
    if (usePg && pool) {
      const uRes = await pool.query("SELECT id, status, created_at, last_active_at, last_sync, extension_connected_at FROM users");
      const entRes = await pool.query("SELECT user_id, status, expires_at, source_payment_id FROM subscription_entitlements WHERE environment = $1", [environment]);
      const delRes = await pool.query("SELECT COUNT(*)::int AS cnt FROM deleted_user_tombstones");
      const fbRes = await pool.query("SELECT COUNT(*)::int AS cnt FROM feedbacks WHERE status IN ('new', 'in_review')");
      const repRes = await pool.query("SELECT COUNT(*)::int AS cnt FROM reports WHERE status = 'pending'");
      const entMap = new Map(entRes.rows.map(e => [e.user_id, e]));

      let activeProUsers = 0, expiredProUsers = 0, complimentaryProUsers = 0;
      for (const e of entRes.rows) {
        const notExpired = !e.expires_at || Number(e.expires_at) > now;
        if (e.status === "active" && notExpired) {
          activeProUsers++;
          if (String(e.source_payment_id || "").startsWith("admin_grant_")) complimentaryProUsers++;
        } else if (e.status === "expired" || (e.status === "active" && !notExpired)) {
          expiredProUsers++;
        }
      }
      const users = uRes.rows;
      const inRange = (ts) => (!fromMs || ts >= fromMs) && (!toMs || ts <= toMs);
      return {
        totalUsers: users.length,
        newUsersInRange: users.filter(u => inRange(Number(u.created_at || 0))).length,
        newUsersToday: users.filter(u => Number(u.created_at || 0) >= dayStart).length,
        newUsersWeek: users.filter(u => Number(u.created_at || 0) >= weekStart).length,
        newUsersMonth: users.filter(u => Number(u.created_at || 0) >= monthStart).length,
        dau: users.filter(u => Number(u.last_active_at || u.last_sync || 0) >= dayStart).length,
        wau: users.filter(u => Number(u.last_active_at || u.last_sync || 0) >= weekStart).length,
        mau: users.filter(u => Number(u.last_active_at || u.last_sync || 0) >= monthStart).length,
        activeProUsers,
        expiredProUsers,
        complimentaryProUsers,
        freeUsers: Math.max(0, users.length - activeProUsers),
        suspendedUsers: users.filter(u => u.status === "suspended").length,
        deletedUsersCount: Number(delRes.rows[0]?.cnt || 0),
        activeExtensionsCount: users.filter(u => Number(u.extension_connected_at || 0) >= monthStart).length,
        openFeedbackCount: Number(fbRes.rows[0]?.cnt || 0),
        pendingReportsCount: Number(repRes.rows[0]?.cnt || 0)
      };
    }
    const registry = loadRegistry();
    const reports = loadReports();
    const feedbacks = loadFeedbacksFile();
    return {
      totalUsers: registry.length,
      newUsersInRange: registry.length,
      newUsersToday: registry.filter(u => Number(u.createdAt || 0) >= dayStart).length,
      newUsersWeek: registry.filter(u => Number(u.createdAt || 0) >= weekStart).length,
      newUsersMonth: registry.filter(u => Number(u.createdAt || 0) >= monthStart).length,
      dau: registry.filter(u => Number(u.lastActiveAt || u.lastSync || 0) >= dayStart).length,
      wau: registry.filter(u => Number(u.lastActiveAt || u.lastSync || 0) >= weekStart).length,
      mau: registry.filter(u => Number(u.lastActiveAt || u.lastSync || 0) >= monthStart).length,
      activeProUsers: registry.filter(u => u.tier === "pro" || u.tier === "paid").length,
      expiredProUsers: 0,
      complimentaryProUsers: 0,
      freeUsers: registry.filter(u => u.tier !== "pro" && u.tier !== "paid").length,
      suspendedUsers: registry.filter(u => u.status === "suspended").length,
      deletedUsersCount: 0,
      activeExtensionsCount: registry.filter(u => Number(u.extensionConnectedAt || 0) >= monthStart).length,
      openFeedbackCount: feedbacks.filter(f => f.status === "new" || f.status === "in_review").length,
      pendingReportsCount: reports.filter(r => r.status === "pending").length
    };
  },

  async getAdminAuditLogsFiltered({ action = null, adminEmail = null, targetUserId = null, fromMs = null, toMs = null, q = "", limit = 100 } = {}) {
    const rows = await this.getAdminAuditLogs(500);
    const ql = String(q || "").trim().toLowerCase();
    return rows.filter(r => {
      if (action && action !== "all" && r.action !== action) return false;
      if (adminEmail && !String(r.adminEmail || "").toLowerCase().includes(String(adminEmail).toLowerCase())) return false;
      if (targetUserId && r.targetUserId !== targetUserId) return false;
      if (fromMs !== null && Number.isFinite(fromMs) && r.createdAt < fromMs) return false;
      if (toMs !== null && Number.isFinite(toMs) && r.createdAt > toMs) return false;
      if (ql) {
        const hay = `${r.action} ${r.adminEmail || ""} ${r.targetUserId || ""} ${r.reason || ""}`.toLowerCase();
        if (!hay.includes(ql)) return false;
      }
      return true;
    }).slice(0, limit);
  },

  async getLegalOverview(currentTermsVer, currentPrivacyVer) {
    if (usePg && pool) {
      const uCnt = await pool.query("SELECT COUNT(*)::int AS cnt FROM users");
      const curAcc = await pool.query(
        "SELECT COUNT(DISTINCT user_id)::int AS cnt FROM user_legal_acceptances WHERE terms_version = $1 AND privacy_version = $2 AND withdrawn_at IS NULL",
        [currentTermsVer, currentPrivacyVer]
      );
      const optIn = await pool.query(
        "SELECT COUNT(DISTINCT user_id)::int AS cnt FROM user_legal_acceptances WHERE analytics_opt_in = TRUE AND withdrawn_at IS NULL"
      );
      const delCnt = await pool.query("SELECT COUNT(*)::int AS cnt FROM deleted_user_tombstones");
      const totalUsers = Number(uCnt.rows[0]?.cnt || 0);
      const currentAccepted = Number(curAcc.rows[0]?.cnt || 0);
      return {
        totalUsers,
        currentAcceptedUsers: currentAccepted,
        usersNeedingReacceptance: Math.max(0, totalUsers - currentAccepted),
        analyticsOptInUsers: Number(optIn.rows[0]?.cnt || 0),
        deletedTombstones: Number(delCnt.rows[0]?.cnt || 0)
      };
    }
    const registry = loadRegistry();
    return {
      totalUsers: registry.length,
      currentAcceptedUsers: 0,
      usersNeedingReacceptance: registry.length,
      analyticsOptInUsers: 0,
      deletedTombstones: 0
    };
  },

  async getExtensionOverview() {
    const now = Date.now();
    const activeWindow = now - 30 * 24 * 60 * 60 * 1000;
    if (usePg && pool) {
      const res = await pool.query("SELECT extension_version, extension_browser, extension_connected_at FROM users WHERE extension_connected_at IS NOT NULL");
      const versionDist = {};
      const browserDist = {};
      let activeCount = 0;
      for (const r of res.rows) {
        const v = r.extension_version || "unknown";
        const b = r.extension_browser || "unknown";
        versionDist[v] = (versionDist[v] || 0) + 1;
        browserDist[b] = (browserDist[b] || 0) + 1;
        if (Number(r.extension_connected_at || 0) >= activeWindow) activeCount++;
      }
      return { connectedAccounts: res.rows.length, activeAccounts30d: activeCount, versionDistribution: versionDist, browserDistribution: browserDist };
    }
    return { connectedAccounts: 0, activeAccounts30d: 0, versionDistribution: {}, browserDistribution: {} };
  },

  async getUserAcquisition(userId) {
    if (!userId) return null;
    if (usePg && pool) {
      const res = await pool.query("SELECT * FROM user_acquisition WHERE user_id = $1 LIMIT 1", [userId]);
      if (!res.rows.length) return null;
      const r = res.rows[0];
      return {
        userId: r.user_id,
        reportedSource: r.reported_source || null,
        reportedSourceDetails: r.reported_source_details || null,
        responseStatus: r.response_status || "unanswered",
        observedSource: r.observed_source || null,
        utmSource: r.utm_source || null,
        utmMedium: r.utm_medium || null,
        utmCampaign: r.utm_campaign || null,
        utmContent: r.utm_content || null,
        referrerDomain: r.referrer_domain || null,
        recordedAt: Number(r.recorded_at || 0),
        updatedAt: Number(r.updated_at || 0),
        attributionSchemaVersion: Number(r.attribution_schema_version || 1)
      };
    }
    if (process.env.NODE_ENV === "production") {
      throw new Error("PostgreSQL is required in production for user acquisition records.");
    }
    return memPaymentStore.userAcquisition.get(userId) || null;
  },

  async recordUserAcquisition({
    userId,
    reportedSource = null,
    reportedSourceDetails = null,
    responseStatus = null,
    observedAttribution = null,
    allowObserved = false
  }) {
    if (!userId) throw new Error("userId is required");
    const now = Date.now();
    const obs = (allowObserved && observedAttribution && typeof observedAttribution === "object")
      ? acquisition.classifyObservedAttribution(observedAttribution)
      : { observedSource: null, utmSource: null, utmMedium: null, utmCampaign: null, utmContent: null, referrerDomain: null };

    let cleanReported = null;
    let cleanDetails = null;
    let cleanStatus = null;

    if (responseStatus === "answered") {
      if (!reportedSource || !acquisition.ALLOWED_SOURCES.has(reportedSource)) {
        throw new Error("Invalid reportedSource identifier");
      }
      cleanReported = reportedSource;
      cleanDetails = reportedSource === "other" ? acquisition.sanitizeSourceDetails(reportedSourceDetails) : null;
      cleanStatus = "answered";
    } else if (responseStatus === "skipped") {
      cleanReported = null;
      cleanDetails = null;
      cleanStatus = "skipped";
    } else if (responseStatus === "unanswered") {
      cleanStatus = "unanswered";
    }

    if (usePg && pool) {
      const existing = await this.getUserAcquisition(userId);
      const nextStatus = cleanStatus || (existing ? existing.responseStatus : "unanswered");
      const nextReported = cleanStatus === "answered"
        ? cleanReported
        : (cleanStatus === "skipped" ? null : (existing ? existing.reportedSource : null));
      const nextDetails = cleanStatus === "answered"
        ? cleanDetails
        : (cleanStatus === "skipped" ? null : (existing ? existing.reportedSourceDetails : null));

      // First-touch preservation: never overwrite existing observed attribution on subsequent logins
      const hasExistingObserved = Boolean(
        existing && (existing.observedSource || existing.utmSource || existing.referrerDomain)
      );
      const nextObsSource = hasExistingObserved ? existing.observedSource : obs.observedSource;
      const nextUtmSource = hasExistingObserved ? existing.utmSource : obs.utmSource;
      const nextUtmMedium = hasExistingObserved ? existing.utmMedium : obs.utmMedium;
      const nextUtmCampaign = hasExistingObserved ? existing.utmCampaign : obs.utmCampaign;
      const nextUtmContent = hasExistingObserved ? existing.utmContent : obs.utmContent;
      const nextRefDomain = hasExistingObserved ? existing.referrerDomain : obs.referrerDomain;

      const res = await pool.query(
        `INSERT INTO user_acquisition (
           user_id, reported_source, reported_source_details, response_status,
           observed_source, utm_source, utm_medium, utm_campaign, utm_content, referrer_domain,
           recorded_at, updated_at, attribution_schema_version
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
         ON CONFLICT (user_id) DO UPDATE SET
           reported_source = CASE
             WHEN $4 IN ('answered','skipped') THEN EXCLUDED.reported_source
             ELSE user_acquisition.reported_source
           END,
           reported_source_details = CASE
             WHEN $4 IN ('answered','skipped') THEN EXCLUDED.reported_source_details
             ELSE user_acquisition.reported_source_details
           END,
           response_status = CASE
             WHEN $4 IN ('answered','skipped') THEN EXCLUDED.response_status
             ELSE user_acquisition.response_status
           END,
           observed_source = COALESCE(user_acquisition.observed_source, EXCLUDED.observed_source),
           utm_source = COALESCE(user_acquisition.utm_source, EXCLUDED.utm_source),
           utm_medium = COALESCE(user_acquisition.utm_medium, EXCLUDED.utm_medium),
           utm_campaign = COALESCE(user_acquisition.utm_campaign, EXCLUDED.utm_campaign),
           utm_content = COALESCE(user_acquisition.utm_content, EXCLUDED.utm_content),
           referrer_domain = COALESCE(user_acquisition.referrer_domain, EXCLUDED.referrer_domain),
           updated_at = EXCLUDED.updated_at
         RETURNING *`,
        [
          userId, nextReported, nextDetails, nextStatus,
          nextObsSource, nextUtmSource, nextUtmMedium, nextUtmCampaign, nextUtmContent, nextRefDomain,
          existing ? existing.recordedAt : now, now, acquisition.ATTRIBUTION_SCHEMA_VERSION
        ]
      );
      const r = res.rows[0];
      return {
        userId: r.user_id,
        reportedSource: r.reported_source || null,
        reportedSourceDetails: r.reported_source_details || null,
        responseStatus: r.response_status,
        observedSource: r.observed_source || null,
        utmSource: r.utm_source || null,
        utmMedium: r.utm_medium || null,
        utmCampaign: r.utm_campaign || null,
        utmContent: r.utm_content || null,
        referrerDomain: r.referrer_domain || null,
        recordedAt: Number(r.recorded_at || 0),
        updatedAt: Number(r.updated_at || 0),
        attributionSchemaVersion: Number(r.attribution_schema_version || 1)
      };
    }

    if (process.env.NODE_ENV === "production") {
      throw new Error("PostgreSQL is required in production for user acquisition records.");
    }

    const existing = memPaymentStore.userAcquisition.get(userId) || null;
    const hasExistingObserved = Boolean(
      existing && (existing.observedSource || existing.utmSource || existing.referrerDomain)
    );
    const nextRow = {
      userId,
      reportedSource: cleanStatus === "answered"
        ? cleanReported
        : (cleanStatus === "skipped" ? null : (existing ? existing.reportedSource : null)),
      reportedSourceDetails: cleanStatus === "answered"
        ? cleanDetails
        : (cleanStatus === "skipped" ? null : (existing ? existing.reportedSourceDetails : null)),
      responseStatus: cleanStatus || (existing ? existing.responseStatus : "unanswered"),
      observedSource: hasExistingObserved ? existing.observedSource : obs.observedSource,
      utmSource: hasExistingObserved ? existing.utmSource : obs.utmSource,
      utmMedium: hasExistingObserved ? existing.utmMedium : obs.utmMedium,
      utmCampaign: hasExistingObserved ? existing.utmCampaign : obs.utmCampaign,
      utmContent: hasExistingObserved ? existing.utmContent : obs.utmContent,
      referrerDomain: hasExistingObserved ? existing.referrerDomain : obs.referrerDomain,
      recordedAt: existing ? existing.recordedAt : now,
      updatedAt: now,
      attributionSchemaVersion: acquisition.ATTRIBUTION_SCHEMA_VERSION
    };
    memPaymentStore.userAcquisition.set(userId, nextRow);
    return { ...nextRow };
  },

  async getAdminAcquisitionAnalytics(filters = {}) {
    if (process.env.NODE_ENV === "production" && !(usePg && pool)) {
      throw new Error("PostgreSQL is required in production for acquisition analytics.");
    }
    const now = Date.now();
    const environment = filters.environment === "live" ? "live" : "test";
    const range = String(filters.range || "all");
    const attributionMode = ["self_reported", "observed", "combined"].includes(filters.attributionMode)
      ? filters.attributionMode
      : "self_reported";
    const sourceFilter = filters.source && filters.source !== "all" ? String(filters.source) : "all";
    const categoryFilter = filters.category && filters.category !== "all" ? String(filters.category) : "all";
    const subscriptionFilter = ["free", "pro"].includes(filters.subscription) ? filters.subscription : "all";
    const activityFilter = ["active", "inactive"].includes(filters.activity) ? filters.activity : "all";
    const profileFilter = ["completed", "incomplete"].includes(filters.profileStatus) ? filters.profileStatus : "all";
    const extensionFilter = ["connected", "not_connected"].includes(filters.extensionStatus) ? filters.extensionStatus : "all";
    const utmSourceFilter = filters.utmSource ? String(filters.utmSource).trim().toLowerCase() : "";
    const utmCampaignFilter = filters.utmCampaign ? String(filters.utmCampaign).trim().toLowerCase() : "";
    const sortBy = ["registrations", "activeUsers", "conversionRate", "grossRevenue", "netRevenue"].includes(filters.sortBy)
      ? filters.sortBy
      : "registrations";
    const sortDir = filters.sortDir === "asc" ? "asc" : "desc";
    const page = Math.max(1, Number(filters.page || 1));
    const pageSize = Math.min(100, Math.max(5, Number(filters.pageSize || 25)));

    // Compute UTC date range
    let fromMs = null;
    let toMs = null;
    const utcNow = new Date(now);
    const startOfTodayUtc = Date.UTC(utcNow.getUTCFullYear(), utcNow.getUTCMonth(), utcNow.getUTCDate());
    if (range === "today") {
      fromMs = startOfTodayUtc;
      toMs = now;
    } else if (range === "yesterday") {
      fromMs = startOfTodayUtc - 86400000;
      toMs = startOfTodayUtc - 1;
    } else if (range === "7d") {
      fromMs = now - 7 * 86400000;
      toMs = now;
    } else if (range === "30d") {
      fromMs = now - 30 * 86400000;
      toMs = now;
    } else if (range === "90d") {
      fromMs = now - 90 * 86400000;
      toMs = now;
    } else if (range === "custom") {
      if (filters.from) {
        const parsedFrom = Date.parse(String(filters.from) + "T00:00:00.000Z");
        if (!Number.isNaN(parsedFrom)) fromMs = parsedFrom;
      }
      if (filters.to) {
        const parsedTo = Date.parse(String(filters.to) + "T23:59:59.999Z");
        if (!Number.isNaN(parsedTo)) toMs = parsedTo;
      }
    }

    const activeCutoff = now - 30 * 86400000;
    const ACTIVATION_EVENTS = new Set([
      "resume_builder_used",
      "cover_letter_tool_used",
      "ats_checker_used",
      "first_autofill_succeeded",
      "autofill_succeeded"
    ]);

    let rawUsers = [];
    const acqMap = new Map();
    const profileCompletedSet = new Set();
    const proEntitlementSet = new Set();
    const paidByUser = new Map(); // userId -> { count, grossPaise }
    const refundByUser = new Map(); // userId -> refundPaise
    const activatedUserSet = new Set();
    const activeEventUserSet = new Set();

    if (usePg && pool) {
      const [uRes, aRes, pRes, entRes, payRes, refRes, evRes, ucRes] = await Promise.all([
        pool.query(environment === "live" ? "SELECT id, role, tier, created_at, last_active_at, last_sync, extension_connected_at FROM users WHERE role != 'admin' AND id NOT LIKE 'test_%' AND id NOT LIKE 'verify_%' AND LOWER(COALESCE(email, '')) NOT LIKE '%@jobxapply.app' AND LOWER(COALESCE(email, '')) NOT LIKE '%@example.com'" : "SELECT id, role, tier, created_at, last_active_at, last_sync, extension_connected_at FROM users WHERE role != 'admin'"),
        pool.query("SELECT user_id, reported_source, reported_source_details, response_status, observed_source, utm_source, utm_medium, utm_campaign, utm_content, referrer_domain FROM user_acquisition"),
        pool.query("SELECT user_id, profile FROM userdata"),
        pool.query("SELECT user_id, status, expires_at FROM subscription_entitlements WHERE environment = $1", [environment]),
        pool.query("SELECT user_id, amount FROM payments WHERE environment = $1 AND payment_status = 'captured' AND user_id IS NOT NULL", [environment]),
        pool.query("SELECT user_id, amount FROM refunds WHERE environment = $1 AND refund_status IN ('processed','confirmed') AND user_id IS NOT NULL", [environment]),
        pool.query("SELECT user_id, event_name, created_at FROM analytics_events WHERE user_id IS NOT NULL AND environment = $3 AND (created_at >= $1 OR event_name = ANY($2))", [activeCutoff, Array.from(ACTIVATION_EVENTS), environment]),
        pool.query("SELECT user_id, used_count FROM usage_counters WHERE environment = $1 AND used_count > 0", [environment])
      ]);

      rawUsers = uRes.rows.map(r => ({
        id: r.id,
        tier: r.tier || "free",
        createdAt: Number(r.created_at || 0),
        lastActiveAt: Number(r.last_active_at || r.last_sync || 0),
        extensionConnected: Boolean(r.extension_connected_at)
      }));

      for (const r of aRes.rows) {
        acqMap.set(r.user_id, {
          reportedSource: r.reported_source || null,
          reportedSourceDetails: r.reported_source_details || null,
          responseStatus: r.response_status || "unanswered",
          observedSource: r.observed_source || null,
          utmSource: r.utm_source || null,
          utmMedium: r.utm_medium || null,
          utmCampaign: r.utm_campaign || null,
          utmContent: r.utm_content || null,
          referrerDomain: r.referrer_domain || null
        });
      }

      for (const r of pRes.rows) {
        const p = r.profile || {};
        const hasName = Boolean(p.fullName && String(p.fullName).trim());
        const hasEmail = Boolean(p.email && String(p.email).trim());
        const hasBody = (Array.isArray(p.skills) && p.skills.length > 0) ||
          (Array.isArray(p.experience) && p.experience.length > 0) ||
          (Array.isArray(p.education) && p.education.length > 0);
        if (hasName && hasEmail && hasBody) profileCompletedSet.add(r.user_id);
      }

      for (const e of entRes.rows) {
        if (e.status === "active" && (!e.expires_at || Number(e.expires_at) > now)) {
          proEntitlementSet.add(e.user_id);
        }
      }

      for (const p of payRes.rows) {
        const prev = paidByUser.get(p.user_id) || { count: 0, grossPaise: 0 };
        prev.count += 1;
        prev.grossPaise += Number(p.amount || 0);
        paidByUser.set(p.user_id, prev);
      }

      for (const rf of refRes.rows) {
        refundByUser.set(rf.user_id, (refundByUser.get(rf.user_id) || 0) + Number(rf.amount || 0));
      }

      for (const ev of evRes.rows) {
        if (ACTIVATION_EVENTS.has(ev.event_name)) activatedUserSet.add(ev.user_id);
        if (Number(ev.created_at || 0) >= activeCutoff) activeEventUserSet.add(ev.user_id);
      }

      for (const uc of ucRes.rows) {
        activatedUserSet.add(uc.user_id);
      }
    } else {
      const reg = loadRegistry().filter(u => u.role !== "admin");
      rawUsers = reg.map(u => {
        let st = null;
        try {
          const uf = getUserFilePath(u.id);
          if (fs.existsSync(uf)) st = JSON.parse(fs.readFileSync(uf, "utf8"));
        } catch (_) {}
        const p = (st && st.profile) || {};
        const hasName = Boolean(p.fullName && String(p.fullName).trim());
        const hasEmail = Boolean(p.email && String(p.email).trim());
        const hasBody = (Array.isArray(p.skills) && p.skills.length > 0) ||
          (Array.isArray(p.experience) && p.experience.length > 0) ||
          (Array.isArray(p.education) && p.education.length > 0);
        if (hasName && hasEmail && hasBody) profileCompletedSet.add(u.id);
        return {
          id: u.id,
          tier: u.tier || "free",
          createdAt: Number(u.createdAt || 0),
          lastActiveAt: Number(u.lastActiveAt || u.lastSync || 0),
          extensionConnected: Boolean(u.extensionConnectedAt)
        };
      });
      for (const [uid, acq] of memPaymentStore.userAcquisition.entries()) {
        acqMap.set(uid, acq);
      }
      for (const e of memPaymentStore.entitlements.values()) {
        if (e.environment === environment && e.status === "active" && (!e.expiresAt || Number(e.expiresAt) > now)) {
          proEntitlementSet.add(e.userId);
        }
      }
      for (const p of memPaymentStore.payments.values()) {
        if (p.environment === environment && p.status === "captured" && p.userId) {
          const prev = paidByUser.get(p.userId) || { count: 0, grossPaise: 0 };
          prev.count += 1;
          prev.grossPaise += Number(p.amount || 0);
          paidByUser.set(p.userId, prev);
        }
      }
      for (const rf of memPaymentStore.refunds.values()) {
        if (rf.environment === environment && (rf.status === "processed" || rf.status === "confirmed") && rf.userId) {
          refundByUser.set(rf.userId, (refundByUser.get(rf.userId) || 0) + Number(rf.amount || 0));
        }
      }
      for (const ev of memPaymentStore.analyticsEvents) {
        if (ev.userId && ACTIVATION_EVENTS.has(ev.eventName)) activatedUserSet.add(ev.userId);
        if (ev.userId && Number(ev.createdAt || 0) >= activeCutoff) activeEventUserSet.add(ev.userId);
      }
      for (const uc of memPaymentStore.usageCounters.values()) {
        if (uc.environment === environment && Number(uc.usedCount || 0) > 0 && uc.userId) {
          activatedUserSet.add(uc.userId);
        }
      }
    }

    // Build enriched cohort records
    const cohort = [];
    for (const u of rawUsers) {
      if (fromMs !== null && u.createdAt < fromMs) continue;
      if (toMs !== null && u.createdAt > toMs) continue;

      const acq = acqMap.get(u.id) || null;
      const responseStatus = acq ? acq.responseStatus : "unanswered";
      const reportedSrc = (acq && acq.responseStatus === "answered" && acq.reportedSource) ? acq.reportedSource : "unknown";
      const observedSrc = (acq && acq.observedSource) ? acq.observedSource : "unknown";

      let effectiveSource = "unknown";
      if (attributionMode === "self_reported") {
        effectiveSource = reportedSrc;
      } else if (attributionMode === "observed") {
        effectiveSource = observedSrc;
      } else {
        effectiveSource = reportedSrc !== "unknown" ? reportedSrc : observedSrc;
      }

      const meta = acquisition.getSourceMeta(effectiveSource);
      const isPro = proEntitlementSet.has(u.id) || u.tier === "pro";
      const isActive = u.lastActiveAt >= activeCutoff || activeEventUserSet.has(u.id);
      const isProfileDone = profileCompletedSet.has(u.id);
      const payInfo = paidByUser.get(u.id) || { count: 0, grossPaise: 0 };
      const refundPaise = refundByUser.get(u.id) || 0;
      const isPaying = payInfo.count > 0;
      const isActivated = activatedUserSet.has(u.id);

      if (sourceFilter !== "all" && effectiveSource !== sourceFilter) continue;
      if (categoryFilter !== "all" && meta.category !== categoryFilter) continue;
      if (subscriptionFilter === "pro" && !isPro) continue;
      if (subscriptionFilter === "free" && isPro) continue;
      if (activityFilter === "active" && !isActive) continue;
      if (activityFilter === "inactive" && isActive) continue;
      if (profileFilter === "completed" && !isProfileDone) continue;
      if (profileFilter === "incomplete" && isProfileDone) continue;
      if (extensionFilter === "connected" && !u.extensionConnected) continue;
      if (extensionFilter === "not_connected" && u.extensionConnected) continue;
      if (utmSourceFilter && String(acq?.utmSource || "").toLowerCase() !== utmSourceFilter) continue;
      if (utmCampaignFilter && String(acq?.utmCampaign || "").toLowerCase() !== utmCampaignFilter) continue;

      cohort.push({
        userId: u.id,
        createdAt: u.createdAt,
        effectiveSource,
        effectiveLabel: meta.label,
        category: meta.category,
        reportedSource: reportedSrc,
        observedSource: observedSrc,
        responseStatus,
        utmSource: acq?.utmSource || null,
        utmCampaign: acq?.utmCampaign || null,
        isPro,
        isActive,
        isProfileDone,
        isActivated,
        extensionConnected: u.extensionConnected,
        isPaying,
        grossPaise: payInfo.grossPaise,
        refundPaise
      });
    }

    const totalRegistrations = cohort.length;
    let answeredCount = 0;
    let skippedCount = 0;
    let unknownOrHistoricalCount = 0;
    let aiCount = 0;
    let organicCount = 0;
    let socialCount = 0;
    let activatedTotal = 0;
    let payingTotal = 0;
    let totalGrossPaise = 0;
    let totalRefundPaise = 0;

    const bySource = new Map();
    const byCategory = new Map();
    const aiBreakdown = { chatgpt: 0, claude: 0, gemini: 0, perplexity: 0 };
    const comparisonMatrix = new Map(); // "reported|observed" -> count
    const campaignMap = new Map(); // "utmSource|utmCampaign" -> { ... }

    const dailyMap = new Map();
    const weeklyMap = new Map();
    const monthlyMap = new Map();

    for (const c of cohort) {
      if (c.responseStatus === "answered") answeredCount++;
      else if (c.responseStatus === "skipped") skippedCount++;

      if (c.effectiveSource === "unknown") unknownOrHistoricalCount++;
      if (c.category === "ai_platform") aiCount++;
      if (c.category === "organic_search") organicCount++;
      if (c.category === "social") socialCount++;
      if (c.isActivated) activatedTotal++;
      if (c.isPaying) payingTotal++;
      totalGrossPaise += c.grossPaise;
      totalRefundPaise += c.refundPaise;

      if (!bySource.has(c.effectiveSource)) {
        bySource.set(c.effectiveSource, {
          source: c.effectiveSource,
          label: c.effectiveLabel,
          category: c.category,
          registrations: 0,
          completedProfiles: 0,
          activatedUsers: 0,
          activeUsers: 0,
          connectedExtensions: 0,
          freeUsers: 0,
          proUsers: 0,
          payingUsers: 0,
          grossPaise: 0,
          refundPaise: 0
        });
      }
      const sRow = bySource.get(c.effectiveSource);
      sRow.registrations += 1;
      if (c.isProfileDone) sRow.completedProfiles += 1;
      if (c.isActivated) sRow.activatedUsers += 1;
      if (c.isActive) sRow.activeUsers += 1;
      if (c.extensionConnected) sRow.connectedExtensions += 1;
      if (c.isPro) sRow.proUsers += 1;
      else sRow.freeUsers += 1;
      if (c.isPaying) sRow.payingUsers += 1;
      sRow.grossPaise += c.grossPaise;
      sRow.refundPaise += c.refundPaise;

      byCategory.set(c.category, (byCategory.get(c.category) || 0) + 1);
      if (Object.prototype.hasOwnProperty.call(aiBreakdown, c.effectiveSource)) {
        aiBreakdown[c.effectiveSource] += 1;
      }

      const pairKey = `${c.reportedSource}|${c.observedSource}`;
      comparisonMatrix.set(pairKey, (comparisonMatrix.get(pairKey) || 0) + 1);

      if (c.utmSource || c.utmCampaign) {
        const ck = `${c.utmSource || "(none)"}|${c.utmCampaign || "(none)"}`;
        if (!campaignMap.has(ck)) {
          campaignMap.set(ck, {
            utmSource: c.utmSource || "(none)",
            utmCampaign: c.utmCampaign || "(none)",
            registrations: 0,
            payingUsers: 0,
            grossPaise: 0
          });
        }
        const crow = campaignMap.get(ck);
        crow.registrations += 1;
        if (c.isPaying) crow.payingUsers += 1;
        crow.grossPaise += c.grossPaise;
      }

      if (c.createdAt > 0) {
        const d = new Date(c.createdAt);
        const dayKey = d.toISOString().slice(0, 10);
        const monthKey = d.toISOString().slice(0, 7);
        // ISO week start (Monday UTC)
        const wd = (d.getUTCDay() + 6) % 7;
        const weekStart = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - wd));
        const weekKey = weekStart.toISOString().slice(0, 10);

        dailyMap.set(dayKey, (dailyMap.get(dayKey) || 0) + 1);
        weeklyMap.set(weekKey, (weeklyMap.get(weekKey) || 0) + 1);
        monthlyMap.set(monthKey, (monthlyMap.get(monthKey) || 0) + 1);
      }
    }

    const sourceRowsAll = Array.from(bySource.values()).map(r => {
      const netPaise = Math.max(0, r.grossPaise - r.refundPaise);
      const sharePct = totalRegistrations > 0 ? Number(((r.registrations / totalRegistrations) * 100).toFixed(2)) : 0;
      const conversionRate = r.registrations > 0 ? Number(((r.payingUsers / r.registrations) * 100).toFixed(2)) : 0;
      return {
        source: r.source,
        label: r.label,
        category: r.category,
        categoryLabel: acquisition.CATEGORY_LABELS[r.category] || r.category,
        registrations: r.registrations,
        sharePct,
        completedProfiles: r.completedProfiles,
        activatedUsers: r.activatedUsers,
        activeUsers: r.activeUsers,
        connectedExtensions: r.connectedExtensions,
        freeUsers: r.freeUsers,
        proUsers: r.proUsers,
        payingUsers: r.payingUsers,
        conversionRate,
        grossRevenueInr: Number((r.grossPaise / 100).toFixed(2)),
        refundsInr: Number((r.refundPaise / 100).toFixed(2)),
        netRevenueInr: Number((netPaise / 100).toFixed(2)),
        grossPaise: r.grossPaise,
        refundPaise: r.refundPaise,
        netPaise
      };
    });

    const sortFieldMap = {
      registrations: "registrations",
      activeUsers: "activeUsers",
      conversionRate: "conversionRate",
      grossRevenue: "grossPaise",
      netRevenue: "netPaise"
    };
    const sf = sortFieldMap[sortBy] || "registrations";
    sourceRowsAll.sort((a, b) => sortDir === "asc" ? (a[sf] - b[sf]) : (b[sf] - a[sf]));

    // Determine top source (excluding unknown if any known source exists)
    const knownSources = sourceRowsAll.filter(r => r.source !== "unknown");
    const topSourceObj = knownSources.length ? knownSources[0] : (sourceRowsAll[0] || null);

    const totalSourcesCount = sourceRowsAll.length;
    const totalPages = Math.max(1, Math.ceil(totalSourcesCount / pageSize));
    const safePage = Math.min(page, totalPages);
    const pagedSources = sourceRowsAll.slice((safePage - 1) * pageSize, safePage * pageSize);

    const pct = (num, den) => den > 0 ? Number(((num / den) * 100).toFixed(2)) : 0;
    const netTotalPaise = Math.max(0, totalGrossPaise - totalRefundPaise);

    return {
      environment,
      attributionMode,
      timezone: "UTC",
      dateRange: { range, fromMs, toMs },
      definitions: {
        cohort: "Non-admin user accounts created within the selected UTC date range and matching active filters.",
        surveyResponseRate: "answeredCount / totalRegistrations",
        activation: "Users with >= 1 meaningful product action (resume_builder_used, cover_letter_tool_used, ats_checker_used, first_autofill_succeeded, autofill_succeeded, or usage_counters > 0); simple login is NOT counted.",
        paidConversion: "Unique users with >= 1 verified captured payment / totalRegistrations in that source. Complimentary Pro grants are excluded from payingUsers and revenue.",
        currentProVsPaid: "proUsers reflects active Pro entitlements (including grants); payingUsers reflects verified captured Razorpay payments."
      },
      summary: {
        totalRegistrations,
        answeredCount,
        skippedCount,
        unknownOrHistoricalCount,
        surveyResponseRatePct: pct(answeredCount, totalRegistrations),
        topSource: topSourceObj ? { source: topSourceObj.source, label: topSourceObj.label, registrations: topSourceObj.registrations } : null,
        aiSharePct: pct(aiCount, totalRegistrations),
        organicSharePct: pct(organicCount, totalRegistrations),
        socialSharePct: pct(socialCount, totalRegistrations),
        activatedUsers: activatedTotal,
        payingUsers: payingTotal,
        paidConversionPct: pct(payingTotal, totalRegistrations),
        grossRevenueInr: Number((totalGrossPaise / 100).toFixed(2)),
        refundsInr: Number((totalRefundPaise / 100).toFixed(2)),
        netRevenueInr: Number((netTotalPaise / 100).toFixed(2)),
        rpvInr: totalRegistrations > 0 ? Number(((netTotalPaise / 100) / totalRegistrations).toFixed(2)) : 0
      },
      categories: Array.from(byCategory.entries()).map(([cat, count]) => ({
        category: cat,
        label: acquisition.CATEGORY_LABELS[cat] || cat,
        count,
        sharePct: pct(count, totalRegistrations)
      })).sort((a, b) => b.count - a.count),
      aiBreakdown: [
        { source: "chatgpt", label: "ChatGPT", count: aiBreakdown.chatgpt },
        { source: "claude", label: "Claude", count: aiBreakdown.claude },
        { source: "gemini", label: "Gemini", count: aiBreakdown.gemini },
        { source: "perplexity", label: "Perplexity", count: aiBreakdown.perplexity }
      ],
      trends: {
        daily: Array.from(dailyMap.entries()).sort((a, b) => a[0].localeCompare(b[0])).slice(-60).map(([date, count]) => ({ period: date, count })),
        weekly: Array.from(weeklyMap.entries()).sort((a, b) => a[0].localeCompare(b[0])).slice(-26).map(([week, count]) => ({ period: week, count })),
        monthly: Array.from(monthlyMap.entries()).sort((a, b) => a[0].localeCompare(b[0])).slice(-24).map(([month, count]) => ({ period: month, count }))
      },
      funnel: [
        { stage: "Registered", count: totalRegistrations, pctOfReg: 100 },
        { stage: "Profile Completed", count: cohort.filter(c => c.isProfileDone).length, pctOfReg: pct(cohort.filter(c => c.isProfileDone).length, totalRegistrations) },
        { stage: "Activated (Product Action)", count: activatedTotal, pctOfReg: pct(activatedTotal, totalRegistrations) },
        { stage: "Extension Connected", count: cohort.filter(c => c.extensionConnected).length, pctOfReg: pct(cohort.filter(c => c.extensionConnected).length, totalRegistrations) },
        { stage: "Paid Conversion", count: payingTotal, pctOfReg: pct(payingTotal, totalRegistrations) }
      ],
      comparison: Array.from(comparisonMatrix.entries()).map(([k, count]) => {
        const [reportedSource, observedSource] = k.split("|");
        return {
          reportedSource,
          reportedLabel: acquisition.getSourceMeta(reportedSource).label,
          observedSource,
          observedLabel: acquisition.getSourceMeta(observedSource).label,
          count
        };
      }).sort((a, b) => b.count - a.count).slice(0, 30),
      campaigns: Array.from(campaignMap.values()).map(cm => ({
        ...cm,
        grossRevenueInr: Number((cm.grossPaise / 100).toFixed(2))
      })).sort((a, b) => b.registrations - a.registrations).slice(0, 50),
      sources: pagedSources,
      allSourcesForExport: sourceRowsAll,
      pagination: { page: safePage, pageSize, totalItems: totalSourcesCount, totalPages }
    };
  }
};

function loadFeedbacksFile() {
  try {
    if (fs.existsSync(FEEDBACKS_FILE)) {
      const raw = fs.readFileSync(FEEDBACKS_FILE, "utf8");
      const parsed = raw.trim() ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    }
  } catch (e) {}
  return [];
}

function saveFeedbacksFile(list) {
  return safeWriteFile(FEEDBACKS_FILE, Array.isArray(list) ? list : []);
}

function mapPgFeedback(r) {
  return {
    id: r.id,
    userId: r.user_id || null,
    reporterName: r.reporter_name || "",
    reporterEmail: r.reporter_email || "",
    category: r.category,
    subject: r.subject,
    message: r.message,
    pageUrl: r.page_url || "",
    screenshots: Array.isArray(r.screenshots) ? r.screenshots : [],
    metadata: r.metadata || {},
    status: r.status || "new",
    adminNotes: r.admin_notes || "",
    resolvedAt: r.resolved_at ? Number(r.resolved_at) : null,
    createdAt: Number(r.created_at),
    updatedAt: Number(r.updated_at)
  };
}

// ── PostgreSQL Row Mappers & Transaction Adapter ──
function mapPgOrder(r) {
  return {
    internalOrderId: r.internal_order_id,
    userId: r.user_id,
    razorpayOrderId: r.razorpay_order_id,
    planId: r.plan_id,
    expectedAmount: Number(r.expected_amount),
    currency: r.currency,
    durationDays: Number(r.duration_days),
    environment: r.environment,
    status: r.status,
    checkoutTermsVersion: r.checkout_terms_version || null,
    checkoutAcceptedAt: r.checkout_accepted_at ? Number(r.checkout_accepted_at) : null,
    createdAt: Number(r.created_at),
    updatedAt: Number(r.updated_at)
  };
}

function mapPgPayment(r) {
  return {
    internalPaymentId: r.internal_payment_id,
    internalOrderId: r.internal_order_id,
    userId: r.user_id,
    razorpayOrderId: r.razorpay_order_id,
    razorpayPaymentId: r.razorpay_payment_id,
    amount: Number(r.amount),
    currency: r.currency,
    paymentStatus: r.payment_status,
    captureStatus: r.capture_status,
    method: r.method,
    environment: r.environment,
    verifiedAt: r.verified_at ? Number(r.verified_at) : null,
    entitlementStatus: r.entitlement_status,
    createdAt: Number(r.created_at),
    updatedAt: Number(r.updated_at)
  };
}

function mapPgEntitlement(r) {
  return {
    userId: r.user_id,
    planId: r.plan_id,
    status: r.status,
    startedAt: r.started_at ? Number(r.started_at) : null,
    expiresAt: r.expires_at ? Number(r.expires_at) : null,
    sourcePaymentId: r.source_payment_id || null,
    environment: r.environment,
    createdAt: Number(r.created_at),
    updatedAt: Number(r.updated_at)
  };
}

function mapPgWebhook(r) {
  return {
    id: r.id,
    eventId: r.event_id,
    eventType: r.event_type,
    environment: r.environment,
    processingStatus: r.processing_status,
    attempts: Number(r.attempts),
    receivedAt: Number(r.received_at),
    processedAt: r.processed_at ? Number(r.processed_at) : null,
    errorMessage: r.error_message || null
  };
}

function mapPgRefund(r) {
  return {
    internalRefundId: r.internal_refund_id,
    razorpayRefundId: r.razorpay_refund_id,
    razorpayPaymentId: r.razorpay_payment_id,
    userId: r.user_id,
    amount: Number(r.amount),
    currency: r.currency,
    refundStatus: r.refund_status,
    environment: r.environment,
    processedAt: r.processed_at ? Number(r.processed_at) : null,
    createdAt: Number(r.created_at)
  };
}

function createPgPaymentTx(client) {
  return {
    async insertOrder(o) {
      await client.query(
        `INSERT INTO payment_orders (internal_order_id, user_id, razorpay_order_id, plan_id, expected_amount, currency, duration_days, environment, status, checkout_terms_version, checkout_accepted_at, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
        [o.internalOrderId, o.userId, o.razorpayOrderId, o.planId, o.expectedAmount, o.currency, o.durationDays, o.environment, o.status, o.checkoutTermsVersion || null, o.checkoutAcceptedAt || null, o.createdAt, o.updatedAt]
      );
      return o;
    },
    async getOrderByRazorpayIdForUpdate(environment, razorpayOrderId) {
      const res = await client.query(
        "SELECT * FROM payment_orders WHERE environment = $1 AND razorpay_order_id = $2 FOR UPDATE",
        [environment, razorpayOrderId]
      );
      return res.rows.length ? mapPgOrder(res.rows[0]) : null;
    },
    async updateOrderStatus(internalOrderId, status) {
      await client.query(
        "UPDATE payment_orders SET status = $1, updated_at = $2 WHERE internal_order_id = $3",
        [status, Date.now(), internalOrderId]
      );
    },
    async getPaymentByRazorpayIdForUpdate(environment, razorpayPaymentId) {
      const res = await client.query(
        "SELECT * FROM payments WHERE environment = $1 AND razorpay_payment_id = $2 FOR UPDATE",
        [environment, razorpayPaymentId]
      );
      return res.rows.length ? mapPgPayment(res.rows[0]) : null;
    },
    async upsertPayment(p) {
      await client.query(
        `INSERT INTO payments (internal_payment_id, internal_order_id, user_id, razorpay_order_id, razorpay_payment_id, amount, currency, payment_status, capture_status, method, environment, verified_at, entitlement_status, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
         ON CONFLICT (environment, razorpay_payment_id) DO UPDATE SET
           payment_status = EXCLUDED.payment_status,
           capture_status = EXCLUDED.capture_status,
           method = COALESCE(EXCLUDED.method, payments.method),
           verified_at = COALESCE(EXCLUDED.verified_at, payments.verified_at),
           entitlement_status = EXCLUDED.entitlement_status,
           updated_at = EXCLUDED.updated_at`,
        [p.internalPaymentId, p.internalOrderId, p.userId, p.razorpayOrderId, p.razorpayPaymentId, p.amount, p.currency, p.paymentStatus, p.captureStatus, p.method || null, p.environment, p.verifiedAt || null, p.entitlementStatus, p.createdAt, p.updatedAt]
      );
      return p;
    },
    async getEntitlementForUpdate(userId, environment = "live") {
      const res = await client.query(
        "SELECT * FROM subscription_entitlements WHERE user_id = $1 AND environment = $2 FOR UPDATE",
        [userId, environment]
      );
      return res.rows.length ? mapPgEntitlement(res.rows[0]) : null;
    },
    async upsertEntitlement(e) {
      await client.query(
        `INSERT INTO subscription_entitlements (user_id, plan_id, status, started_at, expires_at, source_payment_id, environment, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (user_id, environment) DO UPDATE SET
           plan_id = EXCLUDED.plan_id,
           status = EXCLUDED.status,
           started_at = COALESCE(EXCLUDED.started_at, subscription_entitlements.started_at),
           expires_at = EXCLUDED.expires_at,
           source_payment_id = EXCLUDED.source_payment_id,
           updated_at = EXCLUDED.updated_at`,
        [e.userId, e.planId, e.status, e.startedAt, e.expiresAt, e.sourcePaymentId, e.environment, e.createdAt, e.updatedAt]
      );
      return e;
    },
    async updateUserTier(userId, tier) {
      await client.query("UPDATE users SET tier = $1 WHERE id = $2", [tier, userId]);
    },
    async getWebhookEventForUpdate(environment, eventId) {
      const res = await client.query(
        "SELECT * FROM webhook_events WHERE environment = $1 AND event_id = $2 FOR UPDATE",
        [environment, eventId]
      );
      return res.rows.length ? mapPgWebhook(res.rows[0]) : null;
    },
    async upsertWebhookEvent(w) {
      await client.query(
        `INSERT INTO webhook_events (id, event_id, event_type, environment, processing_status, attempts, received_at, processed_at, error_message)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (environment, event_id) DO UPDATE SET
           processing_status = EXCLUDED.processing_status,
           attempts = webhook_events.attempts + 1,
           processed_at = EXCLUDED.processed_at,
           error_message = EXCLUDED.error_message`,
        [w.id, w.eventId, w.eventType, w.environment, w.processingStatus, w.attempts || 1, w.receivedAt, w.processedAt || null, w.errorMessage || null]
      );
      return w;
    },
    async getRefundByRazorpayIdForUpdate(environment, razorpayRefundId) {
      const res = await client.query(
        "SELECT * FROM refunds WHERE environment = $1 AND razorpay_refund_id = $2 FOR UPDATE",
        [environment, razorpayRefundId]
      );
      return res.rows.length ? mapPgRefund(res.rows[0]) : null;
    },
    async upsertRefund(r) {
      await client.query(
        `INSERT INTO refunds (internal_refund_id, razorpay_refund_id, razorpay_payment_id, user_id, amount, currency, refund_status, environment, processed_at, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         ON CONFLICT (environment, razorpay_refund_id) DO UPDATE SET
           refund_status = EXCLUDED.refund_status,
           processed_at = COALESCE(EXCLUDED.processed_at, refunds.processed_at)`,
        [r.internalRefundId, r.razorpayRefundId, r.razorpayPaymentId, r.userId, r.amount, r.currency, r.refundStatus, r.environment, r.processedAt || null, r.createdAt]
      );
      return r;
    },
    async getTotalRefundedForPayment(environment, razorpayPaymentId) {
      const res = await client.query(
        "SELECT COALESCE(SUM(amount), 0) AS total FROM refunds WHERE environment = $1 AND razorpay_payment_id = $2 AND refund_status IN ('processed', 'created')",
        [environment, razorpayPaymentId]
      );
      return Number(res.rows[0]?.total || 0);
    },
    async getPaymentReceiptByPaymentId(environment, razorpayPaymentId) {
      const res = await client.query(
        "SELECT * FROM payment_receipts WHERE environment = $1 AND razorpay_payment_id = $2",
        [environment, razorpayPaymentId]
      );
      return res.rows.length ? mapPgReceipt(res.rows[0]) : null;
    },
    async upsertPaymentReceipt(rc) {
      await client.query(
        `INSERT INTO payment_receipts (receipt_id, user_id, razorpay_payment_id, razorpay_order_id, environment, plan_id, plan_name, amount, currency, customer_name, customer_email, payment_method, validity_start, validity_end, snapshot, animation_seen_at, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
         ON CONFLICT (environment, razorpay_payment_id) DO NOTHING`,
        [rc.receiptId, rc.userId, rc.razorpayPaymentId, rc.razorpayOrderId, rc.environment, rc.planId, rc.planName, rc.amount, rc.currency, rc.customerName || null, rc.customerEmail || null, rc.paymentMethod || null, rc.validityStart, rc.validityEnd, JSON.stringify(rc.snapshot || {}), rc.animationSeenAt || null, rc.createdAt]
      );
      return rc;
    },
    async getActiveFulfilledPaymentsForUser(environment, userId) {
      const res = await client.query(
        "SELECT * FROM payments WHERE environment = $1 AND user_id = $2 AND entitlement_status = 'fulfilled' ORDER BY created_at DESC",
        [environment, userId]
      );
      return res.rows.map(mapPgPayment);
    }
  };
}

function mapPgReceipt(r) {
  return {
    receiptId: r.receipt_id,
    userId: r.user_id,
    razorpayPaymentId: r.razorpay_payment_id,
    razorpayOrderId: r.razorpay_order_id,
    environment: r.environment,
    planId: r.plan_id,
    planName: r.plan_name,
    amount: Number(r.amount),
    currency: r.currency,
    customerName: r.customer_name || null,
    customerEmail: r.customer_email || null,
    paymentMethod: r.payment_method || null,
    validityStart: Number(r.validity_start),
    validityEnd: Number(r.validity_end),
    snapshot: r.snapshot || {},
    animationSeenAt: r.animation_seen_at ? Number(r.animation_seen_at) : null,
    createdAt: Number(r.created_at)
  };
}

// ── Non-Production In-Memory Transactional Store (for automated tests without PG) ──
const memPaymentStore = {
  orders: new Map(),
  payments: new Map(),
  webhooks: new Map(),
  entitlements: new Map(),
  refunds: new Map(),
  usageCounters: new Map(),
  usageOperations: new Map(),
  receipts: new Map(),
  adminAuditLogs: [],
  analyticsEvents: [],
  legalAcceptances: new Map(),
  deletedUserTombstones: new Map(),
  userAcquisition: new Map()
};

let memTxQueue = Promise.resolve();

async function runInMemoryTx(fn, dbApi) {
  const run = async () => {
    const snap = {
      orders: new Map(Array.from(memPaymentStore.orders.entries()).map(([k, v]) => [k, { ...v }])),
      payments: new Map(Array.from(memPaymentStore.payments.entries()).map(([k, v]) => [k, { ...v }])),
      webhooks: new Map(Array.from(memPaymentStore.webhooks.entries()).map(([k, v]) => [k, { ...v }])),
      entitlements: new Map(Array.from(memPaymentStore.entitlements.entries()).map(([k, v]) => [k, { ...v }])),
      refunds: new Map(Array.from(memPaymentStore.refunds.entries()).map(([k, v]) => [k, { ...v }])),
      receipts: new Map(Array.from(memPaymentStore.receipts.entries()).map(([k, v]) => [k, { ...v }]))
    };

    const tx = {
      async insertOrder(o) {
        const key = `${o.environment}:${o.razorpayOrderId}`;
        if (memPaymentStore.orders.has(key)) throw new Error("Duplicate razorpay_order_id");
        memPaymentStore.orders.set(key, { ...o });
        return { ...o };
      },
      async getOrderByRazorpayIdForUpdate(environment, razorpayOrderId) {
        const v = memPaymentStore.orders.get(`${environment}:${razorpayOrderId}`);
        return v ? { ...v } : null;
      },
      async updateOrderStatus(internalOrderId, status) {
        for (const [k, v] of memPaymentStore.orders.entries()) {
          if (v.internalOrderId === internalOrderId) {
            memPaymentStore.orders.set(k, { ...v, status, updatedAt: Date.now() });
          }
        }
      },
      async getPaymentByRazorpayIdForUpdate(environment, razorpayPaymentId) {
        const v = memPaymentStore.payments.get(`${environment}:${razorpayPaymentId}`);
        return v ? { ...v } : null;
      },
      async upsertPayment(p) {
        const key = `${p.environment}:${p.razorpayPaymentId}`;
        const existing = memPaymentStore.payments.get(key);
        memPaymentStore.payments.set(key, existing ? { ...existing, ...p } : { ...p });
        return { ...p };
      },
      async getEntitlementForUpdate(userId, environment = "live") {
        const v = memPaymentStore.entitlements.get(`${userId}:${environment}`);
        return v ? { ...v } : null;
      },
      async upsertEntitlement(e) {
        memPaymentStore.entitlements.set(`${e.userId}:${e.environment}`, { ...e });
        return { ...e };
      },
      async updateUserTier(userId, tier) {
        await dbApi.updateUserTier(userId, tier);
      },
      async getWebhookEventForUpdate(environment, eventId) {
        const v = memPaymentStore.webhooks.get(`${environment}:${eventId}`);
        return v ? { ...v } : null;
      },
      async upsertWebhookEvent(w) {
        const key = `${w.environment}:${w.eventId}`;
        const existing = memPaymentStore.webhooks.get(key);
        memPaymentStore.webhooks.set(key, {
          ...w,
          attempts: existing ? existing.attempts + 1 : (w.attempts || 1)
        });
        return { ...w };
      },
      async getRefundByRazorpayIdForUpdate(environment, razorpayRefundId) {
        const v = memPaymentStore.refunds.get(`${environment}:${razorpayRefundId}`);
        return v ? { ...v } : null;
      },
      async upsertRefund(r) {
        const key = `${r.environment}:${r.razorpayRefundId}`;
        const existing = memPaymentStore.refunds.get(key);
        memPaymentStore.refunds.set(key, existing ? { ...existing, ...r } : { ...r });
        return { ...r };
      },
      async getTotalRefundedForPayment(environment, razorpayPaymentId) {
        let sum = 0;
        for (const r of memPaymentStore.refunds.values()) {
          if (r.environment === environment && r.razorpayPaymentId === razorpayPaymentId && (r.refundStatus === "processed" || r.refundStatus === "created")) {
            sum += Number(r.amount || 0);
          }
        }
        return sum;
      },
      async getActiveFulfilledPaymentsForUser(environment, userId) {
        return Array.from(memPaymentStore.payments.values())
          .filter(p => p.environment === environment && p.userId === userId && p.entitlementStatus === "fulfilled")
          .sort((a, b) => b.createdAt - a.createdAt);
      },
      async getPaymentReceiptByPaymentId(environment, razorpayPaymentId) {
        for (const r of memPaymentStore.receipts.values()) {
          if (r.environment === environment && r.razorpayPaymentId === razorpayPaymentId) return { ...r };
        }
        return null;
      },
      async upsertPaymentReceipt(rc) {
        const existing = Array.from(memPaymentStore.receipts.values()).find(
          r => r.environment === rc.environment && r.razorpayPaymentId === rc.razorpayPaymentId
        );
        if (!existing) {
          memPaymentStore.receipts.set(rc.receiptId, { ...rc });
        }
        return { ...rc };
      }
    };

    try {
      return await fn(tx);
    } catch (err) {
      memPaymentStore.orders = snap.orders;
      memPaymentStore.payments = snap.payments;
      memPaymentStore.webhooks = snap.webhooks;
      memPaymentStore.entitlements = snap.entitlements;
      memPaymentStore.refunds = snap.refunds;
      memPaymentStore.receipts = snap.receipts;
      throw err;
    }
  };

  const next = memTxQueue.then(run, run);
  memTxQueue = next.catch(() => {});
  return next;
}

