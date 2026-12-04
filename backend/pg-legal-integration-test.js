/**
 * Real PostgreSQL 16 Legal & FK Migration Integration Test
 * Runs against an isolated temporary PG 16 cluster (TEST_DATABASE_URL / DATABASE_URL).
 */

const assert = require("assert");
const path = require("path");
const http = require("http");
const { spawn } = require("child_process");
const { Pool } = require("pg");
const jwt = require("jsonwebtoken");

const PG_URL = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL;
if (!PG_URL) {
  console.error("TEST_DATABASE_URL or DATABASE_URL is required");
  process.exit(2);
}

let passed = 0;
let failed = 0;
function check(cond, msg) {
  if (cond) {
    console.log(`  [PASS] ${msg}`);
    passed++;
  } else {
    console.error(`  [FAIL] ${msg}`);
    failed++;
  }
}

async function run() {
  console.log("======================================================");
  console.log("REAL POSTGRESQL 16 LEGAL & FK MIGRATION INTEGRATION");
  console.log("======================================================");

  const pool = new Pool({ connectionString: PG_URL });

  // 1. Seed legacy pre-migration schema with ON DELETE CASCADE on financial tables
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id VARCHAR(255) PRIMARY KEY,
      email VARCHAR(255) UNIQUE NOT NULL,
      name VARCHAR(255),
      password_hash VARCHAR(255),
      role VARCHAR(32) DEFAULT 'user',
      tier VARCHAR(32) DEFAULT 'free',
      created_at BIGINT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS payment_orders (
      internal_order_id VARCHAR(128) PRIMARY KEY,
      user_id VARCHAR(255) REFERENCES users(id) ON DELETE CASCADE,
      razorpay_order_id VARCHAR(128) NOT NULL,
      plan_id VARCHAR(64) NOT NULL,
      expected_amount INT NOT NULL,
      currency VARCHAR(16) NOT NULL,
      duration_days INT NOT NULL,
      environment VARCHAR(16) NOT NULL,
      status VARCHAR(32) NOT NULL DEFAULT 'created',
      created_at BIGINT NOT NULL,
      updated_at BIGINT NOT NULL,
      UNIQUE (environment, razorpay_order_id)
    );
    CREATE TABLE IF NOT EXISTS payments (
      internal_payment_id VARCHAR(128) PRIMARY KEY,
      internal_order_id VARCHAR(128) REFERENCES payment_orders(internal_order_id) ON DELETE SET NULL,
      user_id VARCHAR(255) REFERENCES users(id) ON DELETE CASCADE,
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
    );
    CREATE TABLE IF NOT EXISTS refunds (
      internal_refund_id VARCHAR(128) PRIMARY KEY,
      razorpay_refund_id VARCHAR(128) NOT NULL,
      razorpay_payment_id VARCHAR(128) NOT NULL,
      user_id VARCHAR(255) REFERENCES users(id) ON DELETE CASCADE,
      amount INT NOT NULL,
      currency VARCHAR(16) NOT NULL,
      refund_status VARCHAR(32) NOT NULL,
      environment VARCHAR(16) NOT NULL,
      processed_at BIGINT,
      created_at BIGINT NOT NULL,
      UNIQUE (environment, razorpay_refund_id)
    );
    CREATE TABLE IF NOT EXISTS payment_receipts (
      receipt_id VARCHAR(128) PRIMARY KEY,
      user_id VARCHAR(255) REFERENCES users(id) ON DELETE CASCADE,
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
    );
  `);

  const uid = `pg_legal_u_${Date.now()}`;
  const now = Date.now();
  await pool.query(`INSERT INTO users (id, email, name, created_at) VALUES ($1, $2, $3, $4)`, [uid, "pglegal@example.com", "PG Legal", now]);
  await pool.query(`INSERT INTO payment_orders (internal_order_id, user_id, razorpay_order_id, plan_id, expected_amount, currency, duration_days, environment, status, created_at, updated_at) VALUES ('ord_1', $1, 'rzp_ord_1', 'pro', 19900, 'INR', 30, 'test', 'paid', $2, $2)`, [uid, now]);
  await pool.query(`INSERT INTO payments (internal_payment_id, internal_order_id, user_id, razorpay_order_id, razorpay_payment_id, amount, currency, payment_status, capture_status, environment, created_at, updated_at) VALUES ('pay_1', 'ord_1', $1, 'rzp_ord_1', 'rzp_pay_1', 19900, 'INR', 'captured', 'captured', 'test', $2, $2)`, [uid, now]);
  await pool.query(`INSERT INTO refunds (internal_refund_id, razorpay_refund_id, razorpay_payment_id, user_id, amount, currency, refund_status, environment, created_at) VALUES ('ref_1', 'rzp_ref_1', 'rzp_pay_1', $1, 19900, 'INR', 'processed', 'test', $2)`, [uid, now]);
  await pool.query(`INSERT INTO payment_receipts (receipt_id, user_id, razorpay_payment_id, razorpay_order_id, environment, plan_id, plan_name, amount, currency, customer_name, customer_email, validity_start, validity_end, snapshot, created_at) VALUES ('rcpt_1', $1, 'rzp_pay_1', 'rzp_ord_1', 'test', 'pro', 'Pro Pass', 19900, 'INR', 'PG Legal', 'pglegal@example.com', $2, $2, '{"customerName":"PG Legal","customerEmail":"pglegal@example.com","plan":"pro","amount":19900}'::jsonb, $2)`, [uid, now]);

  // 2. Load db.js and wait for automatic PG schema initialization & FK migration
  process.env.DATABASE_URL = PG_URL;
  const db = require("./db");
  for (let i = 0; i < 30; i++) {
    if (db.isPgAvailable()) break;
    await new Promise(r => setTimeout(r, 200));
  }
  check(db.isPgAvailable(), "db.isPgAvailable() is true after schema initialization");

  // Check tables & RLS
  const tblRes = await pool.query(`SELECT relname, relrowsecurity FROM pg_class WHERE relname IN ('user_legal_acceptances', 'deleted_user_tombstones')`);
  check(tblRes.rows.length === 2 && tblRes.rows.every(r => r.relrowsecurity === true), "user_legal_acceptances & deleted_user_tombstones created with RLS enabled");

  // Check FK migration (confdeltype = 'n' means SET NULL)
  const fkRes = await pool.query(`
    SELECT c.conrelid::regclass::text AS tbl, c.confdeltype
    FROM pg_constraint c
    WHERE c.contype = 'f'
      AND c.confrelid = 'users'::regclass
      AND c.conrelid::regclass::text IN ('payment_orders', 'payments', 'refunds', 'payment_receipts')
  `);
  check(fkRes.rows.length === 4 && fkRes.rows.every(r => r.confdeltype === "n"), "All 4 financial FKs migrated from ON DELETE CASCADE to ON DELETE SET NULL");

  // Check checkout_terms_version column exists
  const colRes = await pool.query(`SELECT column_name FROM information_schema.columns WHERE table_name = 'payment_orders' AND column_name IN ('checkout_terms_version', 'checkout_accepted_at')`);
  check(colRes.rows.length === 2, "payment_orders has checkout_terms_version & checkout_accepted_at columns");

  // 3. Concurrent acceptance requests + analytics consent + withdrawal
  const concAcc = await Promise.all([
    db.recordLegalAcceptance({ userId: uid, termsVersion: "2026-11-26-v3.0", privacyVersion: "2026-11-26-v3.0", acceptanceType: "onboarding", ageConfirmed18Plus: true, analyticsOptIn: false, acceptanceSource: "web" }),
    db.recordLegalAcceptance({ userId: uid, termsVersion: "2026-11-26-v3.0", privacyVersion: "2026-11-26-v3.0", acceptanceType: "onboarding", ageConfirmed18Plus: true, analyticsOptIn: false, acceptanceSource: "web" })
  ]);
  check(concAcc.length === 2 && concAcc[0].termsVersion === "2026-11-26-v3.0", "Concurrent legal acceptance upserts succeed cleanly in PG");

  const optIn = await db.updateAnalyticsConsent(uid, true);
  check(optIn && optIn.analyticsOptIn === true, "PG updateAnalyticsConsent(true) persists");
  const optOut = await db.updateAnalyticsConsent(uid, false);
  check(optOut && optOut.analyticsOptIn === false, "PG updateAnalyticsConsent(false) withdraws consent");

  // 4. Cross-user consent isolation
  const otherAcc = await db.getLegalAcceptance("nonexistent_other_user", "2026-11-26-v3.0", "2026-11-26-v3.0");
  check(otherAcc === null, "Cross-user getLegalAcceptance returns null for other user");

  // 5. Concurrent deletion requests + financial preservation + PII scrubbing
  await Promise.all([db.deleteUser(uid), db.deleteUser(uid)]);
  const usrAfter = await pool.query(`SELECT id FROM users WHERE id = $1`, [uid]);
  const tombAfter = await pool.query(`SELECT user_id FROM deleted_user_tombstones WHERE user_id = $1`, [uid]);
  check(usrAfter.rows.length === 0 && tombAfter.rows.length === 1, "Concurrent deleteUser removes user and writes deleted_user_tombstones");

  const ordAfter = await pool.query(`SELECT user_id, razorpay_order_id FROM payment_orders WHERE internal_order_id = 'ord_1'`);
  const payAfter = await pool.query(`SELECT user_id, razorpay_payment_id FROM payments WHERE internal_payment_id = 'pay_1'`);
  const refAfter = await pool.query(`SELECT user_id, razorpay_refund_id FROM refunds WHERE internal_refund_id = 'ref_1'`);
  const rcptAfter = await pool.query(`SELECT user_id, customer_name, customer_email, snapshot FROM payment_receipts WHERE receipt_id = 'rcpt_1'`);
  check(
    ordAfter.rows[0]?.user_id === null &&
    payAfter.rows[0]?.user_id === null &&
    refAfter.rows[0]?.user_id === null &&
    rcptAfter.rows[0]?.user_id === null &&
    rcptAfter.rows[0]?.customer_name === null &&
    rcptAfter.rows[0]?.customer_email === null &&
    !rcptAfter.rows[0]?.snapshot?.customerName &&
    !rcptAfter.rows[0]?.snapshot?.customerEmail &&
    rcptAfter.rows[0]?.snapshot?.plan === "pro",
    "All 4 financial records preserved with user_id=NULL and receipt PII + snapshot JSONB scrubbed"
  );

  // 6. Stale JWT rejection via sync-server against real PG
  const PORT = 8797;
  const testJwtSecret = process.env.SUPABASE_JWT_SECRET || process.env.JWT_SECRET || "pg_legal_test_secret_1234567890";
  const srv = spawn(process.execPath, [path.join(__dirname, "sync-server.js")], {
    env: { ...process.env, PORT: String(PORT), NODE_ENV: "test", DATABASE_URL: PG_URL, ENFORCE_LEGAL_ACCEPTANCE: "true", JWT_SECRET: testJwtSecret, SUPABASE_JWT_SECRET: testJwtSecret },
    stdio: ["ignore", "pipe", "pipe"]
  });
  try {
    for (let i = 0; i < 60; i++) {
      try {
        const ready = await new Promise((res, rej) => {
          const r = http.get(`http://127.0.0.1:${PORT}/api/status`, (resp) => {
            let d = ""; resp.on("data", c => d += c);
            resp.on("end", () => { try { res(JSON.parse(d)?.paymentHealth?.pgPersistence === true); } catch { res(false); } });
          });
          r.on("error", rej);
        });
        if (ready) break;
      } catch (e) {}
      await new Promise(r => setTimeout(r, 150));
    }
    const staleToken = jwt.sign({
      sub: uid,
      email: "pglegal@example.com",
      role: "authenticated",
      email_confirmed_at: new Date().toISOString(),
      app_metadata: { provider: "google" }
    }, testJwtSecret, { expiresIn: "1h" });

    const staleStatus = await new Promise((resolve, reject) => {
      const r = http.request({
        hostname: "127.0.0.1", port: PORT, path: "/api/profile", method: "GET",
        headers: { Authorization: `Bearer ${staleToken}` }
      }, (resp) => { resp.resume(); resolve(resp.statusCode); });
      r.on("error", reject);
      r.end();
    });
    check(staleStatus === 401, "Stale JWT for deleted PG user rejected with 401 (no resurrection)");
  } finally {
    srv.kill();
  }

  await pool.end();
  console.log("------------------------------------------------------");
  console.log(`PG LEGAL INTEGRATION SUMMARY: TOTAL: ${passed + failed} | PASSED: ${passed} | FAILED: ${failed}`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error("PG Legal Integration fatal error:", err);
  process.exit(1);
});
