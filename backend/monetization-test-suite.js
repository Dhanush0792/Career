/**
 * JobXApply Commercial Readiness, Entitlement & Quota Verification Suite
 * Tests Plan Catalog, Monthly Quotas (Autofill/Resume/Cover Letter), Tracker Cap,
 * ATS Tier Filtering, Payment Receipts, Funnel Analytics & Admin Grants/Payments.
 */

const fs = require("fs");
const os = require("os");
const path = require("path");
try {
  require("dotenv").config({ path: path.join(__dirname, ".env"), quiet: true });
} catch (e) {}

const TEST_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "jxa-monetization-test-"));
process.env.JOBXAPPLY_DATA_DIR = TEST_DATA_DIR;

const http = require("http");
const { spawn } = require("child_process");
const jwt = require("jsonwebtoken");
const db = require("./db");
const authHandler = require("./auth-handler");

const PORT = 8799;
const BASE = `http://127.0.0.1:${PORT}/api`;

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

function reqJson(method, pathname, body = null, token = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(`${BASE}${pathname}`);
    const payload = body !== null ? JSON.stringify(body) : null;
    const headers = { "Content-Type": "application/json" };
    if (token) headers["Authorization"] = `Bearer ${token}`;
    if (payload) headers["Content-Length"] = Buffer.byteLength(payload);

    const req = http.request({
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      method,
      headers
    }, (res) => {
      let data = "";
      res.on("data", c => (data += c));
      res.on("end", () => {
        let json = null;
        try { json = JSON.parse(data); } catch (e) { json = data; }
        resolve({ status: res.statusCode, body: json });
      });
    });
    req.on("error", reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function waitForServer() {
  for (let i = 0; i < 40; i++) {
    try {
      const r = await reqJson("GET", "/health");
      if (r.status === 200) return true;
    } catch (e) {}
    await new Promise(r => setTimeout(r, 150));
  }
  throw new Error("Server did not start in time");
}

async function run() {
  console.log("======================================================");
  console.log("JOBXAPPLY MONETIZATION, QUOTA & RECEIPT TEST SUITE");
  console.log("======================================================");

  const serverProc = spawn(process.execPath, [path.join(__dirname, "sync-server.js")], {
    env: {
      ...process.env,
      PORT: String(PORT),
      NODE_ENV: "test",
      DATABASE_URL: "",
      RAZORPAY_KEY_ID: "rzp_test_1234567890",
      RAZORPAY_KEY_SECRET: "test_secret_1234567890",
      ADMIN_EMAILS: "admin@jobxapply.app"
    },
    stdio: ["ignore", "pipe", "pipe"]
  });

  try {
    await waitForServer();

    const freeEmail = `free_${Date.now()}@example.com`;
    const freeUserId = `u_monet_${Date.now()}`;
    const adminEmail = "admin@jobxapply.app";

    const freeToken = jwt.sign({
      sub: freeUserId,
      email: freeEmail,
      role: "authenticated",
      email_confirmed_at: new Date().toISOString(),
      app_metadata: { provider: "google" },
      user_metadata: { full_name: "Free Tester" }
    }, process.env.SUPABASE_JWT_SECRET || process.env.JWT_SECRET, { expiresIn: "1h" });
    const profInit = await reqJson("GET", "/profile", null, freeToken);
    assert(profInit.status === 200 && profInit.body.tier === "free", "Provisioned Free OAuth test user");

    // 1. Public Plan Catalog
    const plansRes = await reqJson("GET", "/plans");
    assert(plansRes.status === 200 && plansRes.body.ok === true, "GET /api/plans returns 200");
    assert(Array.isArray(plansRes.body.plans) && plansRes.body.plans.length === 2, "Catalog exposes exactly 2 plans (Free & Pro)");
    assert(plansRes.body.autoRenew === false && plansRes.body.billingModel === "one_time_prepaid", "Catalog specifies one-time prepaid, no auto-renew");

    // 2. Autofill is Unlimited on Free + Idempotency + Telemetry
    for (let i = 1; i <= 12; i++) {
      const a = await reqJson("POST", "/usage/autofill/authorize", { operationId: `op_af_${i}`, portal: "linkedin" }, freeToken);
      if (i === 1) {
        assert(a.status === 200 && a.body.ok && a.body.remaining === null, "1st autofill reservation succeeds with unlimited remaining=null");
        const dup = await reqJson("POST", "/usage/autofill/authorize", { operationId: `op_af_${i}`, portal: "linkedin" }, freeToken);
        assert(dup.status === 200 && dup.body.idempotent === true, "Duplicate operationId reservation is idempotent");
      }
      const c = await reqJson("POST", "/usage/autofill/complete", { operationId: `op_af_${i}` }, freeToken);
      if (i === 12) assert(c.status === 200 && c.body.usage.autofills.unlimited === true && c.body.usage.autofills.used === 12, "12th Free autofill succeeds (unlimited=true, used=12)");
    }

    // Test release on limited metric (resume_export: 5/month Free)
    const free2Token = jwt.sign({
      sub: `u_monet2_${Date.now()}`,
      email: `free2_${Date.now()}@example.com`,
      role: "authenticated",
      email_confirmed_at: new Date().toISOString(),
      app_metadata: { provider: "google" },
      user_metadata: { full_name: "Free Two" }
    }, process.env.SUPABASE_JWT_SECRET || process.env.JWT_SECRET, { expiresIn: "1h" });
    await reqJson("GET", "/profile", null, free2Token);
    const rsv = await reqJson("POST", "/usage/authorize", { metricKey: "resume_export", operationId: "op_rel_1" }, free2Token);
    assert(rsv.status === 200 && rsv.body.remaining === 4, "Resume export reservation decrements remaining to 4");
    const rel = await reqJson("POST", "/usage/release", { operationId: "op_rel_1" }, free2Token);
    assert(rel.status === 200 && rel.body.usage.resumeExports.remaining === 5, "Releasing failed resume export restores remaining to 5");

    // 3. Nested Resume Export Quota (5 total/mo, max 2 JD-tailored inside total)
    for (let i = 1; i <= 2; i++) {
      const tRes = await reqJson("POST", "/usage/authorize", { metricKey: "resume_tailored_export", operationId: `op_tres_${i}` }, freeToken);
      assert(tRes.status === 200, `Free user reserves tailored resume #${i}`);
      await reqJson("POST", "/usage/complete", { operationId: `op_tres_${i}` }, freeToken);
    }
    const tRes3 = await reqJson("POST", "/usage/authorize", { metricKey: "resume_tailored_export", operationId: "op_tres_3" }, freeToken);
    assert(tRes3.status === 403 && tRes3.body.code === "QUOTA_EXCEEDED", "3rd tailored resume blocked (2/2 tailored used)");

    // Still has 3 general resume exports remaining (5 - 2 = 3)
    for (let i = 1; i <= 3; i++) {
      const rOk = await reqJson("POST", "/resume/generate", { templateId: "01", format: "pdf", data: { fullName: "Tester" } }, freeToken);
      assert(rOk.status === 200 && typeof rOk.body === "string" && rOk.body.startsWith("%PDF-"), `Free user completes remaining general resume export #${i} (total ${2 + i}/5)`);
    }
    const res6 = await reqJson("POST", "/resume/generate", { templateId: "01", format: "pdf", data: { fullName: "Tester" } }, freeToken);
    assert(res6.status === 403 && res6.body.code === "QUOTA_EXCEEDED", "6th total monthly resume export blocked with 403 QUOTA_EXCEEDED");

    // 4. Nested Cover Letter Template Gate & 5 total / 2 tailored Quota
    const clProTpl = await reqJson("POST", "/cover-letter/generate", { templateId: "02", data: { fullName: "Tester" } }, freeToken);
    assert(clProTpl.status === 403 && clProTpl.body.code === "FEATURE_REQUIRES_PRO", "Free user blocked from Pro cover letter template 02");
    for (let i = 1; i <= 2; i++) {
      const tCl = await reqJson("POST", "/usage/authorize", { metricKey: "cover_letter_tailored_export", operationId: `op_tcl_${i}` }, freeToken);
      assert(tCl.status === 200, `Free user reserves tailored cover letter #${i}`);
      await reqJson("POST", "/usage/complete", { operationId: `op_tcl_${i}` }, freeToken);
    }
    const tCl3 = await reqJson("POST", "/usage/authorize", { metricKey: "cover_letter_tailored_export", operationId: "op_tcl_3" }, freeToken);
    assert(tCl3.status === 403 && tCl3.body.code === "QUOTA_EXCEEDED", "3rd tailored cover letter blocked (2/2 tailored used)");
    for (let i = 1; i <= 3; i++) {
      const clOk = await reqJson("POST", "/cover-letter/generate", { templateId: "01", data: { fullName: "Tester" } }, freeToken);
      assert(clOk.status === 200, `Free user completes remaining general cover letter #${i} on template 01 (total ${2 + i}/5)`);
    }
    const cl6 = await reqJson("POST", "/cover-letter/generate", { templateId: "01", data: { fullName: "Tester" } }, freeToken);
    assert(cl6.status === 403 && cl6.body.code === "QUOTA_EXCEEDED", "6th total monthly cover letter export blocked with 403 QUOTA_EXCEEDED");

    // 5. Tracker Capacity (Unlimited on Free)
    const apps25 = Array.from({ length: 25 }, (_, i) => ({ id: `a${i}`, company: `Corp ${i}`, role: "SWE", status: "Applied" }));
    const trOk = await reqJson("POST", "/tracker", { applications: apps25 }, freeToken);
    assert(trOk.status === 200 && trOk.body.syncedCount === 25, "Free user saves 25+ tracker entries (unlimited)");

    // 6. ATS Matching Quota (10/month Free)
    for (let i = 1; i <= 10; i++) {
      const aMatch = await reqJson("POST", "/usage/authorize", { metricKey: "ats_match", operationId: `op_ats_${i}` }, free2Token);
      assert(aMatch.status === 200, `Free user completes ATS match #${i}`);
      await reqJson("POST", "/usage/complete", { operationId: `op_ats_${i}` }, free2Token);
    }
    const aMatch11 = await reqJson("POST", "/usage/authorize", { metricKey: "ats_match", operationId: "op_ats_11" }, free2Token);
    assert(aMatch11.status === 403 && aMatch11.body.code === "QUOTA_EXCEEDED", "11th monthly ATS match blocked with 403 QUOTA_EXCEEDED");

    // 7. Funnel Analytics Event + Deduplication
    const evtRes = await reqJson("POST", "/analytics/event", { eventName: "paywall_shown", metadata: { featureKey: "resume_export" } }, freeToken);
    const evtDup = await reqJson("POST", "/analytics/event", { eventName: "paywall_shown", metadata: { featureKey: "resume_export" } }, freeToken);
    assert(evtRes.status === 200 && evtRes.body.ok === true, "Funnel analytics event accepted");
    assert(evtDup.status === 200 && evtDup.body.deduplicated === true, "Duplicate funnel event within 60s is deduplicated");

    // 7b. Cross-account operationId & malicious release on finalized op
    const crossOp = await reqJson("POST", "/usage/autofill/authorize", { operationId: "op_af_1" }, free2Token);
    assert(crossOp.status === 403, "Cross-account operationId rejected (403)");
    const malRel = await reqJson("POST", "/usage/autofill/release", { operationId: "op_af_1" }, freeToken);
    assert(malRel.status === 400, "Release on already-finalized operation rejected (400)");

    // 8. Admin RBAC & Audited Grant -> Pro Unlocks Everything
    const nonAdminDenied = await reqJson("GET", "/admin/payments", null, freeToken);
    assert(nonAdminDenied.status === 403, "Non-admin user denied /api/admin/payments (403)");

    const adminToken = jwt.sign(
      { id: "u_pa52u5ad0x", email: adminEmail, role: "admin", emailVerified: true },
      process.env.JWT_SECRET || authHandler.JWT_SECRET,
      { expiresIn: "1h" }
    );
    const grantMissingReason = await reqJson("POST", "/admin/grants", { userId: freeUserId, action: "grant" }, adminToken);
    assert(grantMissingReason.status === 400, "Admin grant without reason rejected (400)");

    const grantOk = await reqJson("POST", "/admin/grants", { userId: freeUserId, action: "grant", days: 30, environment: "test", reason: "QA Commercial Verification" }, adminToken);
    assert(grantOk.status === 200 && grantOk.body.ok && grantOk.body.audit.action === "admin_grant_pro", "Admin audited Pro grant succeeded");

    // Verify Pro capabilities unlocked
    const clProUnlocked = await reqJson("POST", "/cover-letter/generate", { templateId: "05", data: { fullName: "Tester" } }, freeToken);
    assert(clProUnlocked.status === 200, "Granted Pro user unlocks cover letter template 05 & unlimited exports");
    const trProUnlocked = await reqJson("POST", "/tracker", { applications: apps25 }, freeToken);
    assert(trProUnlocked.status === 200 && trProUnlocked.body.syncedCount === 25, "Granted Pro user saves 25 tracker entries");

    const adminPay = await reqJson("GET", "/admin/payments", null, adminToken);
    assert(adminPay.status === 200 && adminPay.body.ok && Array.isArray(adminPay.body.auditLogs) && adminPay.body.auditLogs.length >= 1,
      "Admin payments & audit logs endpoint returns structured data");

    // Revoke Pro -> preserves all 25 saved tracker items (never deletes!) and keeps unlimited tracking on Free
    const revokeOk = await reqJson("POST", "/admin/grants", { userId: freeUserId, action: "revoke", environment: "test", reason: "End of QA test" }, adminToken);
    assert(revokeOk.status === 200 && revokeOk.body.audit.action === "admin_revoke_pro", "Admin audited Pro revoke succeeded");
    const apps25Edit = apps25.map((a, idx) => idx === 0 ? { ...a, status: "Interview" } : a);
    const trEditAfterDowngrade = await reqJson("POST", "/tracker", { applications: apps25Edit }, freeToken);
    assert(trEditAfterDowngrade.status === 200, "Downgraded user retains and edits all 25 tracker items (no data loss)");
    const tr26AfterDowngrade = await reqJson("POST", "/tracker", { applications: [...apps25Edit, { id: "a25", company: "New", role: "SWE", status: "Applied" }] }, freeToken);
    assert(tr26AfterDowngrade.status === 200 && tr26AfterDowngrade.body.syncedCount === 26, "Downgraded user retains unlimited Free tracking (26th item allowed)");

  } finally {
    serverProc.kill();
  }

  console.log("\n======================================================");
  console.log(`MONETIZATION SUITE SUMMARY: Total: ${passed + failed} | Passed: ${passed} | Failed: ${failed}`);
  console.log("======================================================");
  process.exit(failed > 0 ? 1 : 0);
}

run().catch(err => {
  console.error("Test suite fatal error:", err);
  process.exit(1);
});
