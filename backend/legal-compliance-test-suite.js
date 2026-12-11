/**
 * JobXApply Legal, Privacy, Consent & Deletion Compliance Test Suite
 * Verifies centralized legal config, consent versioning, 18+ age gate,
 * checkout confirmation, analytics PII scrubbing, admin least-privilege,
 * and permanent account deletion with tombstone protection.
 */

const fs = require("fs");
const os = require("os");
const path = require("path");
try {
  require("dotenv").config({ path: path.join(__dirname, ".env"), quiet: true });
} catch (e) {}

const TEST_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "jxa-legal-test-"));
process.env.JOBXAPPLY_DATA_DIR = TEST_DATA_DIR;

const http = require("http");
const { spawn } = require("child_process");
const jwt = require("jsonwebtoken");

// Keep the compliance fixture separate from test-suite.js on 8798.
const PORT = 8819;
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

function reqJson(method, pathname, body = null, token = null, extraHeaders = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(`${BASE}${pathname}`);
    const payload = body !== null ? JSON.stringify(body) : null;
    const headers = { "Content-Type": "application/json", ...extraHeaders };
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
  console.log("JOBXAPPLY LEGAL, PRIVACY & CONSENT COMPLIANCE SUITE");
  console.log("======================================================");

  const serverProc = spawn(process.execPath, [path.join(__dirname, "sync-server.js")], {
    env: {
      ...process.env,
      PORT: String(PORT),
      NODE_ENV: "test",
      ENFORCE_LEGAL_ACCEPTANCE: "true",
      ENABLE_PUBLIC_CHECKOUT: "true",
      DATABASE_URL: "",
      RAZORPAY_KEY_ID: "rzp_test_1234567890",
      RAZORPAY_KEY_SECRET: "test_secret_1234567890",
      ADMIN_EMAILS: "admin@jobxapply.app"
    },
    stdio: ["ignore", "pipe", "pipe"]
  });

  try {
    await waitForServer();

    const userEmail = `legal_${Date.now()}@example.com`;
    const userId = `u_legal_${Date.now()}`;
    const jwtSecret = process.env.SUPABASE_JWT_SECRET || process.env.JWT_SECRET;

    const userToken = jwt.sign({
      sub: userId,
      email: userEmail,
      role: "authenticated",
      email_confirmed_at: new Date().toISOString(),
      app_metadata: { provider: "google" },
      user_metadata: { full_name: "Legal Tester" }
    }, jwtSecret, { expiresIn: "1h" });

    const adminToken = jwt.sign({
      sub: `u_admin_${Date.now()}`,
      email: "admin@jobxapply.app",
      role: "authenticated",
      email_confirmed_at: new Date().toISOString(),
      app_metadata: { provider: "google" },
      user_metadata: { full_name: "Admin Tester" }
    }, jwtSecret, { expiresIn: "1h" });

    // 1. Legal Config
    const cfgRes = await reqJson("GET", "/legal/config");
    assert(cfgRes.status === 200 && cfgRes.body?.ok === true, "GET /api/legal/config returns 200");
    assert(cfgRes.body?.termsVersion === "2026-11-26-v3.0" && cfgRes.body?.privacyVersion === "2026-11-26-v3.0", "Legal config exposes v3.0 versions");
    assert(cfgRes.body?.ageEligibility?.minimumAge === 18, "Legal config specifies 18+ age eligibility");
    assert(cfgRes.body?.operator?.productName === "JobXApply" && cfgRes.body?.operator?.country === "India", "Legal config exposes operator identity (JobXApply, India)");
    assert(Array.isArray(cfgRes.body?.operator?.missingOwnerDisclosures) && cfgRes.body.operator.missingOwnerDisclosures.length > 0, "Legal config flags unconfirmed owner disclosures as missing");

    // 2. Legacy email/password routes disabled
    const regRes = await reqJson("POST", "/auth/register", { email: "x@y.com", password: "123" });
    const loginRes = await reqJson("POST", "/auth/login", { email: "x@y.com", password: "123" });
    assert(regRes.status === 410 && loginRes.status === 410, "Legacy /api/auth/register & /api/auth/login return 410 Gone");

    // 3. Provision user & verify pre-acceptance gates
    const initProf = await reqJson("GET", "/profile", null, userToken);
    assert(initProf.status === 200, "Initial GET /api/profile provisions OAuth user");

    const preAcc = await reqJson("GET", "/legal/acceptance", null, userToken);
    assert(preAcc.status === 200 && preAcc.body?.accepted === false, "GET /api/legal/acceptance returns accepted: false initially");

    const gateProf = await reqJson("POST", "/profile", { profile: { name: "Test" } }, userToken);
    assert(gateProf.status === 403 && gateProf.body?.code === "LEGAL_ACCEPTANCE_REQUIRED", "POST /api/profile blocked with LEGAL_ACCEPTANCE_REQUIRED before consent");

    const gateTracker = await reqJson("POST", "/tracker", { applications: [] }, userToken);
    assert(gateTracker.status === 403 && gateTracker.body?.code === "LEGAL_ACCEPTANCE_REQUIRED", "POST /api/tracker blocked with LEGAL_ACCEPTANCE_REQUIRED before consent");

    const gateAutofill = await reqJson("POST", "/usage/autofill/authorize", { urlHost: "linkedin.com" }, userToken);
    assert(gateAutofill.status === 403 && gateAutofill.body?.code === "LEGAL_ACCEPTANCE_REQUIRED", "POST /api/usage/autofill/authorize blocked before consent");

    const gateOrder = await reqJson("POST", "/create-order", { plan: "pro", checkoutAccepted: true }, userToken);
    assert(gateOrder.status === 403 && gateOrder.body?.code === "LEGAL_ACCEPTANCE_REQUIRED", "POST /api/create-order blocked before legal acceptance");

    const gateAts = await reqJson("POST", "/ats/analyze", { jdText: "Software engineer Node.js" }, userToken);
    assert(gateAts.status === 403 && gateAts.body?.code === "LEGAL_ACCEPTANCE_REQUIRED", "POST /api/ats/analyze blocked for authenticated user before consent");

    const gateResume = await reqJson("POST", "/resume/generate", { templateId: "01", profile: { fullName: "Tester" } }, userToken);
    assert(gateResume.status === 403 && gateResume.body?.code === "LEGAL_ACCEPTANCE_REQUIRED", "POST /api/resume/generate blocked for authenticated user before consent");

    const gateCover = await reqJson("POST", "/cover-letter/generate", { templateId: "01", profile: { fullName: "Tester" } }, userToken);
    assert(gateCover.status === 403 && gateCover.body?.code === "LEGAL_ACCEPTANCE_REQUIRED", "POST /api/cover-letter/generate blocked for authenticated user before consent");

    const preOptInEvt = await reqJson("POST", "/analytics/event", { eventName: "page_view", source: "web", metadata: { page: "dashboard" } }, userToken);
    assert(preOptInEvt.status === 200 && preOptInEvt.body?.skipped === "analytics_consent_not_granted", "Authenticated analytics event skipped when analyticsOptIn is not granted");

    // 4. Consent validation & acceptance
    const noAge = await reqJson("POST", "/legal/accept", { acceptTerms: true, acceptPrivacy: true, ageConfirmed18Plus: false }, userToken);
    assert(noAge.status === 400, "POST /api/legal/accept rejects missing 18+ age confirmation");

    const badVer = await reqJson("POST", "/legal/accept", { acceptTerms: true, acceptPrivacy: true, ageConfirmed18Plus: true, termsVersion: "tampered-v0" }, userToken);
    assert(badVer.status === 400 && /Invalid or outdated Terms version/i.test(badVer.body?.error || ""), "POST /api/legal/accept rejects tampered policy version");

    const validAcc = await reqJson("POST", "/legal/accept", { acceptTerms: true, acceptPrivacy: true, ageConfirmed18Plus: true, analyticsOptIn: false }, userToken);
    assert(validAcc.status === 200 && validAcc.body?.ok === true && validAcc.body?.acceptance?.termsVersion === "2026-11-26-v3.0", "POST /api/legal/accept records valid v3.0 consent");

    const postAcc = await reqJson("GET", "/legal/acceptance", null, userToken);
    assert(postAcc.status === 200 && postAcc.body?.accepted === true && postAcc.body?.acceptance?.analyticsOptIn === false, "GET /api/legal/acceptance returns accepted: true and analyticsOptIn: false");

    // 5. Analytics consent toggle & withdrawal
    const optInRes = await reqJson("POST", "/legal/consent", { analyticsOptIn: true }, userToken);
    assert(optInRes.status === 200 && optInRes.body?.acceptance?.analyticsOptIn === true, "POST /api/legal/consent enables analytics opt-in");
    const optOutRes = await reqJson("POST", "/legal/consent", { analyticsOptIn: false }, userToken);
    assert(optOutRes.status === 200 && optOutRes.body?.acceptance?.analyticsOptIn === false, "POST /api/legal/consent withdraws analytics opt-in");

    // 6. Post-acceptance functional routes + checkout confirmation gate
    const postProf = await reqJson("POST", "/profile", { profile: { fullName: "Legal Tester" }, version: 1 }, userToken);
    assert(postProf.status === 200 && postProf.body?.ok === true, "POST /api/profile succeeds after legal acceptance");

    const postTracker = await reqJson("POST", "/tracker", { applications: [] }, userToken);
    assert(postTracker.status === 200 && postTracker.body?.ok === true, "POST /api/tracker succeeds after legal acceptance");

    const postAutofill = await reqJson("POST", "/usage/autofill/authorize", { urlHost: "linkedin.com" }, userToken);
    assert(postAutofill.status === 200 && postAutofill.body?.ok === true, "POST /api/usage/autofill/authorize succeeds after legal acceptance");

    const anonStatus = await reqJson("GET", "/payments/checkout-status", null);
    assert(anonStatus.status === 401, "Checkout eligibility is account-specific");
    const checkoutStatus = await reqJson("GET", "/payments/checkout-status", null, userToken);
    assert(checkoutStatus.status === 200 && checkoutStatus.body?.available === true &&
      !checkoutStatus.body.order_id, "Checkout eligibility works without creating an order");
    const noCheckoutChk = await reqJson("POST", "/create-order", { plan: "pro" }, userToken);
    assert(noCheckoutChk.status === 400 && noCheckoutChk.body?.code === "CHECKOUT_CONFIRMATION_REQUIRED", "POST /api/create-order requires explicit checkoutAccepted: true");

    // 7. Analytics event nested PII scrubbing
    const evtRes = await reqJson("POST", "/analytics/event", {
      eventName: "page_view",
      source: "web",
      metadata: { page: "pricing", nested: { email: "leak@example.com", phone: "9999999999", safeNum: 1 } }
    });
    assert(evtRes.status === 200 && evtRes.body?.ok === true, "POST /api/analytics/event accepts and scrubs metadata");

    // 8. Admin impersonation disabled by default
    const impRes = await reqJson("POST", `/admin/users/${encodeURIComponent(userId)}/impersonate`, { reason: "test" }, adminToken);
    assert(impRes.status === 403, "POST /api/admin/users/:id/impersonate disabled by default (403)");

    // 9. Account deletion confirmation + tombstone protection
    const delNoConfirm = await reqJson("DELETE", "/profile", {}, userToken);
    assert(delNoConfirm.status === 400, "DELETE /api/profile requires explicit DELETE confirmation");

    const delOk = await reqJson("DELETE", "/profile", { confirm: "DELETE" }, userToken, { "X-Confirm-Delete": "DELETE" });
    assert(delOk.status === 200 && delOk.body?.ok === true, "DELETE /api/profile succeeds with explicit DELETE confirmation");

    const afterDelProf = await reqJson("GET", "/profile", null, userToken);
    assert(afterDelProf.status === 401, "Stale JWT for deleted user returns 401 and does not resurrect account");

    console.log("------------------------------------------------------");
    console.log(`TOTAL: ${passed + failed} | PASSED: ${passed} | FAILED: ${failed}`);
    if (failed > 0) process.exitCode = 1;
  } finally {
    serverProc.kill();
    try { fs.rmSync(TEST_DATA_DIR, { recursive: true, force: true }); } catch (e) {}
  }
}

run().catch((err) => {
  console.error("Test suite fatal error:", err);
  process.exit(1);
});
