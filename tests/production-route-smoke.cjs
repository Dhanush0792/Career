const assert = require("node:assert/strict");
const { existsSync, readdirSync, statSync } = require("node:fs");
const { resolve, sep } = require("node:path");
const { chromium } = require("playwright");
const { AxeBuilder } = require("@axe-core/playwright");

const frontend = resolve(__dirname, "../frontend");
const origin = "http://127.0.0.1:8780";
const memberRoutes = new Set(["dashboard", "profile-setup", "resume-builder", "cover-letter", "tracker",
  "settings", "extension-setup", "onboarding", "autofill-lab", "apply-sandbox", "jobs"]);
const axeRoutes = new Set(["index.html", "pricing.html", "dashboard.html", "profile-setup.html",
  "ats-checker.html", "admin/communications.html"]);
const viewports = [[1366, 768], [1440, 900], [1920, 1080], [390, 844]];

async function configure(browser, profile) {
  const context = await browser.newContext({ serviceWorkers: "block", reducedMotion: "reduce" });
  if (profile !== "visitor") {
    await context.addInitScript(role => {
      const claims = btoa(JSON.stringify({ sub: "route-fixture", email: "candidate@example.invalid",
        exp: Math.floor(Date.now() / 1000) + 3600, role: "authenticated" }));
      localStorage.setItem("jxa_token", "e30." + claims + ".fixture");
      localStorage.setItem("jxa_user_email", "candidate@example.invalid");
      localStorage.setItem("jxa_last_active", String(Date.now()));
      localStorage.setItem("jxa_role", role);
      localStorage.setItem("jxa_analytics_opt_out", "1");
    }, profile);
  }
  await context.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (url.pathname.startsWith("/api/") && ["localhost", "127.0.0.1"].includes(url.hostname)) {
      const headers = { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Headers": "Authorization, Content-Type",
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
      if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      if (url.pathname === "/api/admin/session") {
        return route.fulfill({ status: profile === "admin" ? 200 : 403, headers,
          json: { ok: profile === "admin", user: { email: "candidate@example.invalid", role: profile } } });
      }
      return route.fulfill({ headers, json: { ok: true, available: false, profile: {}, applications: [], tier: "free",
        accepted: true, ageConfirmed18Plus: true, data: [], events: [], campaigns: [], config: {} } });
    }
    if (url.origin !== origin) return route.abort();
    const relative = url.pathname === "/" ? "index.html" : decodeURIComponent(url.pathname.slice(1));
    const file = resolve(frontend, relative);
    if (file.startsWith(frontend + sep) && existsSync(file) && statSync(file).isFile()) {
      return route.fulfill({ path: file });
    }
    return route.fulfill({ status: 404, body: "Local asset missing" });
  });
  return context;
}

async function main() {
  const browser = await chromium.launch({ channel: "msedge" });
  try {
    const contexts = Object.fromEntries(await Promise.all(["visitor", "user", "admin"].map(async profile =>
      [profile, await configure(browser, profile)])));
    const routes = [
      ...readdirSync(frontend).filter(name => name.endsWith(".html")),
      ...readdirSync(resolve(frontend, "admin")).filter(name => name.endsWith(".html")).map(name => "admin/" + name)
    ].sort();
    for (const file of routes.filter(file => !process.env.JXA_SMOKE_ROUTES ||
      process.env.JXA_SMOKE_ROUTES.split(",").includes(file))) {
      const profile = file.startsWith("admin/") && file !== "admin/login.html" ? "admin" :
        memberRoutes.has(file.slice(0, -5)) ? "user" : "visitor";
      const page = await contexts[profile].newPage();
      const result = { route: "/" + file, profile, overflow: [], pageErrors: 0, missingLocalAssets: [], redirects: {} };
      page.on("pageerror", () => { result.pageErrors++; });
      page.on("response", response => {
        const url = new URL(response.url());
        if (url.origin === origin && response.status() === 404 && !result.missingLocalAssets.includes(url.pathname)) {
          result.missingLocalAssets.push(url.pathname);
        }
      });
      for (const [width, height] of viewports) {
        await page.setViewportSize({ width, height });
        const response = await page.goto(origin + "/" + file, { waitUntil: "domcontentloaded" });
        assert.equal(response?.status(), 200, file);
        await page.locator("body").waitFor({ state: "attached" });
        await page.evaluate(() => document.fonts.ready);
        const final = new URL(page.url()).pathname;
        if (final !== "/" + file) result.redirects[width] = final;
        if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) {
          result.overflow.push(width);
          if (process.env.JXA_SMOKE_DETAILS) {
            result.overflowElements = await page.evaluate(() => [...document.querySelectorAll("body *")]
              .filter(element => element.getBoundingClientRect().right > innerWidth + 1)
              .slice(0, 15).map(element => [element.localName, element.id || element.className.baseVal || element.className,
                Math.round(element.getBoundingClientRect().right)]));
          }
        }
        if (width === 390 && axeRoutes.has(file)) {
          const { violations } = await new AxeBuilder({ page }).analyze();
          result.axe = violations.filter(item => ["serious", "critical"].includes(item.impact)).map(item => item.id);
          if (process.env.JXA_SMOKE_DETAILS) {
            result.axeDetails = Object.fromEntries(violations.filter(item => result.axe.includes(item.id))
              .map(item => [item.id, item.nodes.slice(0, 12).map(node => node.target)]));
          }
        }
        if (process.env.JXA_SMOKE_SCREENSHOTS && [390, 1366].includes(width)) {
          await page.screenshot({
            path: resolve(process.env.JXA_SMOKE_SCREENSHOTS, file.replaceAll("/", "-") + "-" + width + ".png"),
            animations: "disabled"
          });
        }
      }
      console.log(JSON.stringify(result));
      await page.close();
    }
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
