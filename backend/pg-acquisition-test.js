// backend/pg-acquisition-test.js — Real PostgreSQL 16 Acquisition, RLS, Aggregation & Restart Persistence Test
"use strict";

const { Pool } = require("pg");

const TEST_DB_URL = process.env.TEST_DATABASE_URL || "";
if (!TEST_DB_URL) {
  console.error("[BLOCKED] TEST_DATABASE_URL is required.");
  process.exit(1);
}
process.env.DATABASE_URL = TEST_DB_URL;
const db = require("./db");

let passed = 0;
let failed = 0;
function check(cond, msg) {
  if (cond) { passed++; console.log(`  [PASS] ${msg}`); }
  else { failed++; console.error(`  [FAIL] ${msg}`); }
}

async function run() {
  console.log("======================================================");
  console.log("REAL POSTGRESQL 16 ACQUISITION & ANALYTICS INTEGRATION");
  console.log("======================================================");

  for (let i = 0; i < 40; i++) {
    if (db.isPgAvailable()) break;
    await new Promise(r => setTimeout(r, 100));
  }
  check(db.isPgAvailable(), "db.isPgAvailable() is true");

  const pool = new Pool({ connectionString: TEST_DB_URL });
  try {
    // 1. RLS verification
    const rlsRes = await pool.query(
      "SELECT relname, relrowsecurity FROM pg_class WHERE relname = 'user_acquisition'"
    );
    check(rlsRes.rows.length === 1 && rlsRes.rows[0].relrowsecurity === true, "user_acquisition table exists with RLS enabled");

    // 2. Empty DB state
    const emptyAnalytics = await db.getAdminAcquisitionAnalytics({ environment: "test" });
    check(
      emptyAnalytics.summary.totalRegistrations === 0 &&
      emptyAnalytics.summary.topSource === null &&
      emptyAnalytics.sources.length === 0,
      "Empty DB returns clean 0 registrations and null topSource without errors"
    );

    // 3. Seed synthetic users (historical user, AI user, paid user, refunded user, complimentary Pro grant user)
    const now = Date.now();
    const tenDaysAgo = now - 10 * 86400000;
    const users = [
      { id: "pg_acq_hist", email: "hist@example.org", createdAt: tenDaysAgo, tier: "free" },
      { id: "pg_acq_ai", email: "ai@example.org", createdAt: now - 3600000, tier: "pro" },
      { id: "pg_acq_grant", email: "grant@example.org", createdAt: now - 1800000, tier: "pro" },
      { id: "pg_acq_ext", email: "ext@example.org", createdAt: now - 600000, tier: "free" }
    ];
    for (const u of users) {
      await pool.query(
        "INSERT INTO users (id, email, name, role, tier, created_at, last_sync, last_active_at, extension_connected_at) VALUES ($1,$2,$3,'user',$4,$5,$6,$6,$7)",
        [u.id, u.email, "Test User", u.tier, u.createdAt, now, u.id === "pg_acq_ext" ? now : null]
      );
      await pool.query(
        "INSERT INTO userdata (user_id, profile, applications) VALUES ($1,$2,'[]'::jsonb)",
        [u.id, u.id === "pg_acq_ai" ? JSON.stringify({ fullName: "AI User", email: u.email, skills: ["Python"] }) : null]
      );
    }

    // Record acquisition for ai, grant, ext (leave hist without row to verify Unknown/Historical!)
    await db.recordUserAcquisition({
      userId: "pg_acq_ai",
      reportedSource: "chatgpt",
      responseStatus: "answered",
      observedAttribution: { utmSource: "chatgpt", utmCampaign: "ai_launch" },
      allowObserved: true
    });
    await db.recordUserAcquisition({
      userId: "pg_acq_grant",
      reportedSource: "reddit",
      responseStatus: "answered",
      allowObserved: false
    });
    await db.recordUserAcquisition({
      userId: "pg_acq_ext",
      reportedSource: "edge_store",
      responseStatus: "answered",
      allowObserved: false
    });

    // Activation event for pg_acq_ai
    await pool.query(
      "INSERT INTO analytics_events (id, user_id, event_name, environment, source, metadata, created_at) VALUES ($1,$2,'resume_builder_used','test','web','{}'::jsonb,$3)",
      ["ev_1", "pg_acq_ai", now]
    );

    // Verified payment + partial refund for pg_acq_ai (19900 paise = ₹199, refund 5000 paise = ₹50)
    await pool.query(
      "INSERT INTO payment_orders (internal_order_id, user_id, razorpay_order_id, plan_id, expected_amount, currency, duration_days, environment, status, created_at, updated_at) VALUES ('ord_1','pg_acq_ai','rzp_ord_1','pro_30d',19900,'INR',30,'test','paid',$1,$1)",
      [now]
    );
    await pool.query(
      "INSERT INTO payments (internal_payment_id, internal_order_id, user_id, razorpay_order_id, razorpay_payment_id, amount, currency, payment_status, capture_status, environment, entitlement_status, created_at, updated_at) VALUES ('pay_1','ord_1','pg_acq_ai','rzp_ord_1','rzp_pay_1',19900,'INR','captured','captured','test','fulfilled',$1,$1)",
      [now]
    );
    await pool.query(
      "INSERT INTO refunds (internal_refund_id, razorpay_refund_id, razorpay_payment_id, user_id, amount, currency, refund_status, environment, created_at) VALUES ('ref_1','rzp_ref_1','rzp_pay_1','pg_acq_ai',5000,'INR','processed','test',$1)",
      [now]
    );

    // Complimentary Pro grant for pg_acq_grant (must NOT count as paying user or revenue!)
    await pool.query(
      "INSERT INTO subscription_entitlements (user_id, plan_id, status, started_at, expires_at, source_payment_id, environment, created_at, updated_at) VALUES ('pg_acq_grant','pro_30d','active',$1,$2,'admin_grant_123','test',$1,$1)",
      [now, now + 86400000 * 30]
    );

    const all = await db.getAdminAcquisitionAnalytics({ environment: "test", range: "all" });
    check(all.summary.totalRegistrations === 4, "All-time cohort counts 4 users (including historical)");
    check(all.summary.unknownOrHistoricalCount === 1, "Historical user without acquisition row counted as Unknown / Historical");
    check(all.summary.payingUsers === 1, "Paying users counts only verified captured payment (complimentary Pro grant excluded)");
    check(all.summary.grossRevenueInr === 199 && all.summary.refundsInr === 50 && all.summary.netRevenueInr === 149, "Gross (₹199), Refunds (₹50), and Net Revenue (₹149) aggregated accurately");
    check(all.summary.activatedUsers === 1, "Activation counts meaningful product action (resume_builder_used)");

    const todayOnly = await db.getAdminAcquisitionAnalytics({ environment: "test", range: "today" });
    check(todayOnly.summary.totalRegistrations === 3, "Date range 'today' excludes 10-day-old historical user");

    const aiFiltered = await db.getAdminAcquisitionAnalytics({ environment: "test", category: "ai_platform" });
    check(aiFiltered.summary.totalRegistrations === 1 && aiFiltered.summary.aiSharePct === 100, "Category filter 'ai_platform' isolates ChatGPT user");

    // Persistence across fresh query/connection & deletion cascade
    const fetchedAcq = await db.getUserAcquisition("pg_acq_ai");
    check(fetchedAcq && fetchedAcq.reportedSource === "chatgpt" && fetchedAcq.utmCampaign === "ai_launch", "PG user_acquisition persists cleanly");

    await db.deleteUser("pg_acq_ai");
    const afterDel = await pool.query("SELECT * FROM user_acquisition WHERE user_id = 'pg_acq_ai'");
    check(afterDel.rows.length === 0, "deleteUser cascades and deletes user_acquisition row in PostgreSQL");
  } finally {
    await pool.end();
  }

  console.log("------------------------------------------------------");
  console.log(`PG ACQUISITION SUMMARY: TOTAL: ${passed + failed} | PASSED: ${passed} | FAILED: ${failed}`);
  process.exit(failed > 0 ? 1 : 0);
}

run().catch(err => {
  console.error("Fatal PG error:", err);
  process.exit(1);
});
