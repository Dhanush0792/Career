/**
 * Executable Real PostgreSQL Integration Verification Suite for JobXApply
 *
 * Usage:
 *   Set TEST_DATABASE_URL (or DATABASE_URL) to an isolated PostgreSQL test database, then run:
 *   node backend/pg-integration-test.js
 *
 * Safety: Never run against production customer data without explicit isolation.
 */

const path = require("path");
try {
  require("dotenv").config({ path: path.join(__dirname, ".env"), quiet: true });
} catch (e) {}

const connStr = process.env.TEST_DATABASE_URL || "";
if (!connStr) {
  console.error("[BLOCKED] TEST_DATABASE_URL is not set. Refusing to run against production DATABASE_URL.");
  console.error("Owner action: Set TEST_DATABASE_URL to an isolated PostgreSQL database (never production) and re-run.");
  process.exit(2);
}

process.env.DATABASE_URL = connStr;
process.env.RAZORPAY_KEY_ID = process.env.RAZORPAY_KEY_ID || "rzp_test_pg_integration";
process.env.RAZORPAY_KEY_SECRET = process.env.RAZORPAY_KEY_SECRET || "pg_integration_rzp_secret_123";
process.env.RAZORPAY_WEBHOOK_SECRET = process.env.RAZORPAY_WEBHOOK_SECRET || "pg_integration_wh_secret_123";

const crypto = require("crypto");
const { Pool } = require("pg");
const db = require("./db");
const paymentService = require("./payment-service");
const entitlementService = require("./entitlement-service");

let passed = 0;
let failed = 0;
function assert(cond, msg) {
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
  console.log("JOBXAPPLY REAL POSTGRESQL INTEGRATION VERIFICATION");
  console.log("======================================================");

  const isLocal = /@(localhost|127\.0\.0\.1)(:|\/|$)/i.test(connStr) || /sslmode=disable/i.test(connStr);
  const sslOpt = (isLocal && process.env.DB_SSL_REJECT_UNAUTHORIZED !== "true")
    ? false
    : (process.env.DB_SSL_REJECT_UNAUTHORIZED === "true" ? { rejectUnauthorized: true } : { rejectUnauthorized: false });

  const pool = new Pool({
    connectionString: connStr,
    ssl: sslOpt
  });

  // Wait for db.js pool initialization
  for (let i = 0; i < 30; i++) {
    if (db.isPgAvailable()) break;
    await new Promise(r => setTimeout(r, 200));
  }
  assert(db.isPgAvailable(), "db.isPgAvailable() is true after schema initialization");

  const testEmail = `pg_test_${Date.now()}@example.com`;
  let testUserId = null;
  let otherUserId = null;
  try {
    const createdUser = await db.createUser({ email: testEmail, name: "PG Tester", passwordHash: "" });
    testUserId = createdUser.id;

    // 1. Verify all 14 tables & RLS enabled
    const tblRes = await pool.query(`
      SELECT tablename, rowsecurity FROM pg_tables
      WHERE schemaname = 'public'
      AND tablename IN (
        'users','userdata','reports','telemetry','payment_orders','payments',
        'webhook_events','subscription_entitlements','refunds',
        'usage_counters','usage_operations','payment_receipts','admin_audit_logs','analytics_events'
      )
    `);
    assert(tblRes.rows.length === 14, `All 14 expected tables exist (found ${tblRes.rows.length})`);
    assert(tblRes.rows.every(r => r.rowsecurity === true), "RLS is enabled on all 14 tables");

    // 2. Verify usage_counters primary key includes environment
    const pkRes = await pool.query(`
      SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint
      WHERE conrelid = 'usage_counters'::regclass AND contype = 'p'
    `);
    assert(pkRes.rows[0]?.def?.includes("environment"), "usage_counters PK includes environment for test/live isolation");

    // 3. Real PG transaction rollback test
    let rolledBack = false;
    try {
      await db.withPaymentTransaction(async (tx) => {
        await tx.insertOrder({
          internalOrderId: `ord_rb_${Date.now()}`,
          userId: testUserId,
          razorpayOrderId: `order_rb_${Date.now()}`,
          planId: "pro",
          expectedAmount: 19900,
          currency: "INR",
          durationDays: 30,
          environment: "test",
          status: "created",
          createdAt: Date.now(),
          updatedAt: Date.now()
        });
        throw new Error("Simulated failure for PG rollback");
      });
    } catch (e) {
      rolledBack = true;
    }
    const pendingAfterRb = await db.getPendingOrdersByUser(testUserId, "test");
    assert(rolledBack && pendingAfterRb.length === 0, "PostgreSQL transaction rollback leaves 0 partial orders");

    await db.updateUserStatus(testUserId, "suspended");
    const suspEmail = await db.getUserByEmail(testEmail);
    const suspId = await db.getUserById(testUserId);
    assert(suspEmail?.status === "suspended" && suspId?.status === "suspended", "PG getUserByEmail & getUserById return status='suspended'");
    await db.updateUserStatus(testUserId, "active");

    // 4. Concurrent quota reservations (limit=2, 5 concurrent attempts -> exactly 2 succeed)
    const periodKey = "2026-11";
    const attempts = await Promise.all(
      Array.from({ length: 5 }, (_, i) => db.reserveUsageOperation({
        operationId: `pg_conc_${testUserId}_${i}`,
        userId: testUserId,
        periodKey,
        metricKey: "autofill",
        environment: "test",
        limit: 2
      }))
    );
    const okAttempt = attempts.find(a => a.ok);
    const okCount = attempts.filter(a => a.ok).length;
    assert(okCount === 2, `Concurrent PG quota reservations with limit=2 allowed exactly 2 (got ${okCount})`);

    // 5. Concurrent atomic tracker saves (limit=20)
    const apps20 = Array.from({ length: 20 }, (_, i) => ({ id: `t${i}` }));
    const apps21 = Array.from({ length: 21 }, (_, i) => ({ id: `t${i}` }));
    const [t20, t21] = await Promise.all([
      db.saveApplicationsAtomic({ userId: testUserId, applications: apps20, maxLimit: 20 }),
      db.saveApplicationsAtomic({ userId: testUserId, applications: apps21, maxLimit: 20 })
    ]);
    assert(t20.ok === true && t21.ok === false, "Concurrent PG atomic tracker check allows 20 and rejects 21");

    // 6. Database ownership & feedbacks table check
    const fbTbl = await pool.query("SELECT tablename, tableowner FROM pg_tables WHERE schemaname='public' AND tablename='feedbacks'");
    const curUserRes = await pool.query("SELECT current_user");
    assert(fbTbl.rows.length === 1 && fbTbl.rows[0].tableowner === curUserRes.rows[0].current_user,
      `feedbacks table exists and is owned by isolated test user (${curUserRes.rows[0].current_user})`);

    // 7. Real PostgreSQL payment idempotency & concurrent verification replay protection
    const orderId = `order_pg_${Date.now()}`;
    const paymentId = `pay_pg_${Date.now()}`;
    const sig = crypto.createHmac("sha256", process.env.RAZORPAY_KEY_SECRET).update(`${orderId}|${paymentId}`).digest("hex");
    await db.withPaymentTransaction(async (tx) => {
      await tx.insertOrder({
        internalOrderId: `ord_int_pg_${Date.now()}`,
        userId: testUserId,
        razorpayOrderId: orderId,
        planId: "pro",
        expectedAmount: 19900,
        currency: "INR",
        durationDays: 30,
        environment: "test",
        status: "created",
        createdAt: Date.now(),
        updatedAt: Date.now()
      });
    });
    const mockRzp = {
      payments: {
        fetch: async (pid) => ({ id: pid, order_id: orderId, amount: 19900, currency: "INR", status: "captured", captured: true, method: "upi" })
      }
    };
    const verifiedUser = { id: testUserId, email: testEmail, emailVerified: true };
    const [v1, v2] = await Promise.all([
      paymentService.verifyCheckoutAndFulfill({ user: verifiedUser, razorpayOrderId: orderId, razorpayPaymentId: paymentId, razorpaySignature: sig, rzpClient: mockRzp }),
      paymentService.verifyCheckoutAndFulfill({ user: verifiedUser, razorpayOrderId: orderId, razorpayPaymentId: paymentId, razorpaySignature: sig, rzpClient: mockRzp })
    ]);
    const payRows = await pool.query("SELECT COUNT(*)::int AS cnt FROM payments WHERE razorpay_payment_id = $1", [paymentId]);
    const rcptRows = await pool.query("SELECT COUNT(*)::int AS cnt FROM payment_receipts WHERE user_id = $1", [testUserId]);
    assert((v1.ok && v2.ok) && payRows.rows[0].cnt === 1 && rcptRows.rows[0].cnt === 1,
      `Concurrent PG payment verification created exactly 1 payment & 1 receipt (payments=${payRows.rows[0].cnt}, receipts=${rcptRows.rows[0].cnt})`);

    // 8. Cross-user operationId release rejection in real PG
    const otherUser = await db.createUser({ email: `pg_other_${Date.now()}@example.com`, name: "Other PG User", passwordHash: "" });
    otherUserId = otherUser.id;
    const crossRel = await entitlementService.releaseUsage({ user: { id: otherUserId }, operationId: okAttempt.operationId });
    assert(crossRel.ok === false && crossRel.statusCode === 403, `Cross-user PG quota release rejected with 403 (got ${crossRel.statusCode})`);
  } finally {
    if (testUserId) await pool.query("DELETE FROM users WHERE id = $1", [testUserId]).catch(() => {});
    if (otherUserId) await pool.query("DELETE FROM users WHERE id = $1", [otherUserId]).catch(() => {});
    await pool.end();
  }

  console.log(`\nPG INTEGRATION SUMMARY: Total: ${passed + failed} | Passed: ${passed} | Failed: ${failed}`);
  process.exit(failed > 0 ? 1 : 0);
}

run().catch(err => {
  console.error("PG integration suite error:", err);
  process.exit(1);
});
