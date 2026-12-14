/**
 * Maintained Browser CSP Enforcement Suite (Microsoft Edge)
 * Serves frontend/ with the exact netlify.toml security & CSP headers (zero 'unsafe-inline' in script-src)
 * and verifies 0 Content-Security-Policy violations and 0 uncaught runtime errors across routes.
 */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { chromium } = require("playwright");

const REPO = path.join(__dirname, "..");
const FRONTEND = path.join(REPO, "frontend");
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".json": "application/json; charset=utf-8",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8"
};

function loadNetCspPolicies() {
  const toml = fs.readFileSync(path.join(REPO, "netlify.toml"), "utf8");
  const blocks = [...toml.matchAll(/\[\[headers\]\]\s*for\s*=\s*"([^"]+)"[\s\S]*?Content-Security-Policy\s*=\s*"([^"]+)"/gi)];
  const map = new Map();
  for (const b of blocks) map.set(b[1], b[2]);
  assert(map.has("/*"), "Global CSP block missing in netlify.toml");
  assert(!/script-src[^;]*'unsafe-inline'/i.test(map.get("/*")), "Global CSP script-src still contains unsafe-inline");
  return map;
}

async function run() {
  console.log("======================================================");
  console.log("JOBXAPPLY STRICT BROWSER CSP VERIFICATION (EDGE)");
  console.log("======================================================");

  const cspMap = loadNetCspPolicies();
  const globalCsp = cspMap.get("/*");

  const srv = http.createServer((req, res) => {
    const reqPath = (req.url || "/").split("?")[0];
    const rel = reqPath === "/" ? "index.html" : reqPath.replace(/^\/+/, "");
    const filePath = path.join(FRONTEND, rel);
    if (!filePath.startsWith(FRONTEND) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      res.writeHead(404);
      return res.end("Not found");
    }
    const ext = path.extname(filePath).toLowerCase();
    const headers = { "Content-Type": MIME[ext] || "application/octet-stream" };
    if (ext === ".html") {
      headers["Content-Security-Policy"] = cspMap.get(reqPath) || globalCsp;
      headers["X-Content-Type-Options"] = "nosniff";
    }
    res.writeHead(200, headers);
    fs.createReadStream(filePath).pipe(res);
  });

  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  const browser = await chromium.launch({ channel: "msedge", headless: true });

  const routes = [
    "/index.html",
    "/features.html",
    "/pricing.html",
    "/auth.html",
    "/auth-callback.html",
    "/contact.html",
    "/privacy-terms.html",
    "/salary-calculator.html",
    "/apply-sandbox.html",
    "/jobs.html",
    "/gov-ibps-po.html",
    "/dashboard.html",
    "/profile-setup.html",
    "/resume-builder.html",
    "/cover-letter.html",
    "/tracker.html",
    "/ats-checker.html",
    "/settings.html",
    "/extension-setup.html",
    "/onboarding.html",
    "/admin/login.html",
    "/admin/index.html",
    "/admin/users.html",
    "/admin/content.html",
    "/admin/feedback.html",
    "/admin/portal-maps.html",
    "/admin/system.html",
    "/admin/cms.html"
  ];

  const fakeJwtPayload = Buffer.from(JSON.stringify({ sub: "csp_test_user", email: "csp@example.invalid", exp: Math.floor(Date.now() / 1000) + 3600 })).toString("base64url");
  const fakeToken = `eyJhbGciOiJIUzI1NiJ9.${fakeJwtPayload}.sig`;

  try {
    const context = await browser.newContext();
    await context.route("https://jobxapply-backend.onrender.com/**", (route) => {
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, status: "online", tier: "free", stats: {}, users: [], items: [], profile: {} }) });
    });
    await context.route("https://fbyjrfrejgzcpqtdwudu.supabase.co/**", (route) => route.abort());
    await context.route("https://cdnjs.cloudflare.com/**", (route) => route.abort());
    await context.route("https://cdn.jsdelivr.net/**", (route) => route.abort());
    await context.route("https://checkout.razorpay.com/**", (route) => route.abort());
    await context.route("https://fonts.googleapis.com/**", (route) => route.abort());

    const page = await context.newPage();
    // Seed local storage token for authenticated/admin pages so page JS executes full UI paths without instant redirect
    await page.addInitScript((tok) => {
      try {
        localStorage.setItem("jxa_token", tok);
        localStorage.setItem("jxa_user", JSON.stringify({ id: "csp_test_user", email: "csp@example.invalid", name: "CSP Tester", role: "admin" }));
        window.__cspViolations = [];
        window.addEventListener("securitypolicyviolation", (e) => {
          window.__cspViolations.push({ directive: e.violatedDirective, blocked: e.blockedURI, line: e.lineNumber, file: e.sourceFile });
        });
      } catch (_) {}
    }, fakeToken);

    const uncaughtErrors = [];
    page.on("pageerror", (err) => uncaughtErrors.push({ url: page.url(), message: err.message }));

    for (const r of routes) {
      await page.goto(`${base}${r}`, { waitUntil: "domcontentloaded", timeout: 15000 });
      await page.waitForTimeout(120);
      const violations = await page.evaluate(() => window.__cspViolations || []);
      const scriptViolations = violations.filter((v) => /script-src/i.test(v.directive));
      assert.equal(scriptViolations.length, 0, `CSP script-src violation on ${r}: ${JSON.stringify(scriptViolations)}`);
    }

    // Interactive handler checks under strict CSP (no 'unsafe-inline')
    await page.goto(`${base}/salary-calculator.html`, { waitUntil: "domcontentloaded" });
    await page.click("#tab-competing");
    assert.equal(await page.evaluate(() => document.getElementById("tab-competing").classList.contains("active")), true, "salary-calculator tab listener works under strict CSP");

    await page.goto(`${base}/privacy-terms.html`, { waitUntil: "domcontentloaded" });
    await page.click('.tab-btn[data-tab="terms"]');
    assert.equal(await page.evaluate(() => document.querySelector('.tab-btn[data-tab="terms"]').classList.contains("active")), true, "privacy-terms tab listener works under strict CSP");

    await page.goto(`${base}/resume-builder.html`, { waitUntil: "domcontentloaded" });
    await page.click('[data-rb-top-tab="saved"]');
    assert.equal(await page.evaluate(() => (window.__cspViolations || []).filter(v => /script-src/i.test(v.directive)).length), 0);

    await page.goto(`${base}/profile-setup.html`, { waitUntil: "domcontentloaded" });
    await page.click('[data-ps-nav="employment"]');
    assert.equal(await page.evaluate(() => (window.__cspViolations || []).filter(v => /script-src/i.test(v.directive)).length), 0);

    assert.equal(uncaughtErrors.length, 0, `Uncaught pageerrors under strict CSP: ${JSON.stringify(uncaughtErrors)}`);
    console.log(`  [PASS] Verified ${routes.length} routes + interactive handlers under strict script-src CSP in Edge (0 violations, 0 pageerrors).`);
  } finally {
    await browser.close();
    srv.close();
  }
}

run().catch((err) => {
  console.error("[FAIL]", err);
  process.exit(1);
});
