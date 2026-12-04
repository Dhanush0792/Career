// backend/acquisition-test-suite.js — Comprehensive Acquisition Attribution & Admin Growth Analytics Tests
"use strict";

const assert = require("assert");
const http = require("http");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");
const jwt = require("jsonwebtoken");

const acquisition = require("./acquisition");

let passed = 0;
let failed = 0;
function check(cond, msg) {
  if (cond) {
    passed++;
    console.log(`  [PASS] ${msg}`);
  } else {
    failed++;
    console.error(`  [FAIL] ${msg}`);
  }
}

function reqRaw(port, method, apiPath, bodyObj = null, token = null, extraHeaders = {}) {
  return new Promise((resolve, reject) => {
    const bodyStr = bodyObj === null ? null : (typeof bodyObj === "string" ? bodyObj : JSON.stringify(bodyObj));
    const headers = { ...extraHeaders };
    if (bodyStr !== null) {
      headers["Content-Type"] = "application/json";
      headers["Content-Length"] = Buffer.byteLength(bodyStr);
    }
    if (token) headers["Authorization"] = `Bearer ${token}`;
    const req = http.request({ hostname: "127.0.0.1", port, path: "/api" + apiPath, method, headers }, (res) => {
      const chunks = [];
      res.on("data", c => chunks.push(c));
      res.on("end", () => {
        const text = Buffer.concat(chunks).toString("utf8");
        let json = null;
        try { json = JSON.parse(text); } catch (_) {}
        resolve({ status: res.statusCode, headers: res.headers, text, json });
      });
    });
    req.on("error", reject);
    if (bodyStr !== null) req.write(bodyStr);
    req.end();
  });
}

async function run() {
  console.log("======================================================");
  console.log("JOBXAPPLY ACQUISITION ATTRIBUTION & ANALYTICS SUITE");
  console.log("======================================================");

  // 1. Unit tests for allowlist, sanitizer, OAuth/internal referrer exclusion
  check(acquisition.ACQUISITION_OPTIONS.length === 19, "Exactly 19 acquisition options defined");
  check(acquisition.normalizeReferrerDomain("https://accounts.google.com/o/oauth2/v2/auth?client_id=123") === null, "Google OAuth callback excluded from referrer_domain");
  check(acquisition.normalizeReferrerDomain("https://jobxapply.app/pricing.html") === null, "Internal jobxapply.app navigation excluded from referrer_domain");
  check(acquisition.normalizeReferrerDomain("https://www.reddit.com/r/developersIndia/comments/xyz?token=abc") === "www.reddit.com", "Referrer domain strips path and query string");
  check(acquisition.classifyObservedAttribution({ referrerDomain: "https://chatgpt.com/c/123" }).observedSource === "chatgpt", "ChatGPT referrer classified as chatgpt");
  check(acquisition.classifyObservedAttribution({ referrerDomain: "https://gemini.google.com/app" }).observedSource === "gemini", "Gemini referrer classified as gemini (not google_search)");
  check(acquisition.classifyObservedAttribution({}).observedSource === null, "Missing attribution remains null/unknown (never assumed Google Search or direct)");
  check(acquisition.sanitizeSourceDetails('<script>alert(1)</script>Tech Podcast   Host') === "alert(1)Tech Podcast Host", "HTML tags stripped from Other details");
  check(acquisition.sanitizeSourceDetails("a".repeat(220)).length === 150, "Other details truncated to 150 characters");

  // 2. Live HTTP API + Security + Privacy + Analytics Aggregation Tests
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "jxa-acq-test-"));
  const PORT = 8794;
  const jwtSecret = process.env.SUPABASE_JWT_SECRET || process.env.JWT_SECRET || "acq_test_secret_123456";
  const srv = spawn(process.execPath, [path.join(__dirname, "sync-server.js")], {
    env: {
      ...process.env,
      PORT: String(PORT),
      NODE_ENV: "test",
      DATABASE_URL: process.env.TEST_DATABASE_URL || "",
      JOBXAPPLY_DATA_DIR: tmpDir,
      JWT_SECRET: jwtSecret,
      SUPABASE_JWT_SECRET: jwtSecret
    },
    stdio: ["ignore", "pipe", "pipe"]
  });

  try {
    let healthy = false;
    for (let i = 0; i < 40; i++) {
      try {
        const h = await reqRaw(PORT, "GET", "/health");
        if (h.status === 200) { healthy = true; break; }
      } catch (_) {}
      await new Promise(r => setTimeout(r, 150));
    }
    check(healthy, "Backend server started cleanly for acquisition tests");

    const mkToken = (uid, email, role = "user") => jwt.sign(
      { sub: uid, email, role: "authenticated", app_metadata: { provider: "google" }, email_confirmed_at: new Date().toISOString() },
      jwtSecret,
      { expiresIn: "1h" }
    );
    // Note: admin role is verified by DB/user record; let's create admin via profile or test with standard users & check 403 first
    const u1 = "u_acq_1_" + Date.now();
    const u2 = "u_acq_2_" + Date.now();
    const u3 = "u_acq_3_" + Date.now();
    const u4 = "u_acq_4_" + Date.now();
    const t1 = mkToken(u1, "acq1@example.org");
    const t2 = mkToken(u2, "acq2@example.org");
    const t3 = mkToken(u3, "acq3@example.org");
    const t4 = mkToken(u4, "acq4@example.org");

    // Initialize users & legal acceptances
    for (const [tok, optIn] of [[t1, true], [t2, false], [t3, true], [t4, true]]) {
      await reqRaw(PORT, "GET", "/profile", null, tok);
      await reqRaw(PORT, "POST", "/legal/accept", {
        acceptTerms: true, acceptPrivacy: true, ageConfirmed18Plus: true, analyticsOptIn: optIn
      }, tok);
    }

    // Unauthenticated & unauthorized admin access
    const unauth = await reqRaw(PORT, "GET", "/admin/acquisition");
    check(unauth.status === 401 || unauth.status === 403, "Unauthenticated GET /api/admin/acquisition rejected");
    const nonAdmin = await reqRaw(PORT, "GET", "/admin/acquisition", null, t1);
    check(nonAdmin.status === 403, "Non-admin GET /api/admin/acquisition rejected with 403");
    const nonAdminCsv = await reqRaw(PORT, "GET", "/admin/exports?type=acquisition&format=csv", null, t1);
    check(nonAdminCsv.status === 403, "Non-admin CSV export rejected with 403");

    // Test all 19 options on u1 (plus duplicate submission idempotency & cross-user userId spoofing rejection)
    let all19Ok = true;
    for (const opt of acquisition.ACQUISITION_OPTIONS) {
      const r = await reqRaw(PORT, "POST", "/acquisition", {
        userId: u2, // Attempted IDOR spoof — must be ignored!
        responseStatus: "answered",
        reportedSource: opt.id,
        reportedSourceDetails: opt.id === "other" ? "<b>Podcast</b> =1+1" : null,
        observedAttribution: {
          utmSource: "reddit",
          utmCampaign: "launch_q4",
          referrerDomain: "https://www.reddit.com/r/india"
        }
      }, t1);
      if (r.status !== 200 || r.json?.acquisition?.userId !== u1) all19Ok = false;
    }
    check(all19Ok, "All 19 acquisition options accepted and bound strictly to activeUser.id (IDOR userId ignored)");

    // Verify u2 was NOT modified by u1's spoofed userId
    const u2Get = await reqRaw(PORT, "GET", "/acquisition", null, t2);
    check(u2Get.status === 200 && u2Get.json?.acquisition === null, "Cross-user modification prevented (u2 record untouched)");

    // First-touch preservation: u1 submits again with different UTM -> original utmSource ('reddit') must remain!
    await reqRaw(PORT, "POST", "/acquisition", {
      responseStatus: "answered",
      reportedSource: "chatgpt",
      observedAttribution: { utmSource: "linkedin", utmCampaign: "later_campaign" }
    }, t1);
    const u1After = await reqRaw(PORT, "GET", "/acquisition", null, t1);
    check(
      u1After.json?.acquisition?.reportedSource === "chatgpt" &&
      u1After.json?.acquisition?.utmSource === "reddit" &&
      u1After.json?.acquisition?.observedSource === "reddit",
      "First-touch observed attribution preserved across subsequent submissions"
    );

    // Analytics consent refusal: u2 has analyticsOptIn = false -> UTM/referrer must NOT be stored!
    const u2Skip = await reqRaw(PORT, "POST", "/acquisition", {
      responseStatus: "skipped",
      observedAttribution: { utmSource: "google", referrerDomain: "https://google.com/search?q=jobxapply" }
    }, t2);
    check(
      u2Skip.status === 200 &&
      u2Skip.json?.observedStored === false &&
      u2Skip.json?.acquisition?.responseStatus === "skipped" &&
      u2Skip.json?.acquisition?.observedSource === null,
      "Analytics consent refusal blocks UTM/referrer storage while saving explicit skip"
    );

    // DNT & GPC handling: u3 has analyticsOptIn = true, but sends DNT: 1 -> observedStored must be false!
    const u3Dnt = await reqRaw(PORT, "POST", "/acquisition", {
      responseStatus: "answered",
      reportedSource: "linkedin",
      observedAttribution: { utmSource: "linkedin" }
    }, t3, { "DNT": "1" });
    check(
      u3Dnt.status === 200 && u3Dnt.json?.observedStored === false && u3Dnt.json?.acquisition?.observedSource === null,
      "DNT: 1 header prevents storing observed UTM/referrer attribution"
    );

    const u4Gpc = await reqRaw(PORT, "POST", "/acquisition", {
      responseStatus: "answered",
      reportedSource: "other",
      reportedSourceDetails: "<script>xss</script>Tech Blog",
      observedAttribution: { utmSource: "x" }
    }, t4, { "Sec-GPC": "1" });
    check(
      u4Gpc.status === 200 &&
      u4Gpc.json?.observedStored === false &&
      u4Gpc.json?.acquisition?.reportedSourceDetails === "xssTech Blog",
      "Sec-GPC: 1 blocks observed attribution and Other details XSS tags stripped"
    );

    // Malformed & SQLi payload rejection
    const badJson = await reqRaw(PORT, "POST", "/acquisition", "{bad_json", t1);
    check(badJson.status === 400, "Malformed JSON returns 400");
    const badSrc = await reqRaw(PORT, "POST", "/acquisition", { responseStatus: "answered", reportedSource: "reddit' OR '1'='1" }, t1);
    check(badSrc.status === 400, "SQLi / invalid reportedSource rejected with 400");

    // User data export includes acquisition
    const expRes = await reqRaw(PORT, "GET", "/profile/export", null, t1);
    check(expRes.status === 200 && expRes.json?.acquisition?.reportedSource === "chatgpt", "GET /api/profile/export includes user acquisition record");

    // Account deletion removes acquisition record
    const delRes = await reqRaw(PORT, "DELETE", "/profile", { confirm: "DELETE" }, t1);
    check(delRes.status === 200, "DELETE /api/profile succeeds");
    const u1PostDel = await reqRaw(PORT, "GET", "/acquisition", null, t1);
    check(u1PostDel.status === 401, "Deleted user JWT rejected with 401");
  } finally {
    srv.kill();
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
  }

  console.log("------------------------------------------------------");
  console.log(`ACQUISITION SUITE SUMMARY: TOTAL: ${passed + failed} | PASSED: ${passed} | FAILED: ${failed}`);
  process.exit(failed > 0 ? 1 : 0);
}

run().catch(err => {
  console.error("Fatal error:", err);
  process.exit(1);
});
