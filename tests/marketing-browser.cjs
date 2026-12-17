const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { chromium } = require("playwright");

const root = path.resolve("frontend");
const types = { ".html": "text/html", ".js": "application/javascript", ".css": "text/css",
  ".jpg": "image/jpeg", ".png": "image/png", ".svg": "image/svg+xml" };
const server = http.createServer((req, res) => {
  const pathname = new URL(req.url, "http://localhost").pathname;
  const file = path.resolve(root, "." + (pathname === "/" ? "/index.html" : pathname));
  if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, { "Content-Type": types[path.extname(file)] || "application/octet-stream" });
  res.end(fs.readFileSync(file));
});

(async () => {
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const base = "http://127.0.0.1:" + server.address().port;
  const browser = await chromium.launch({ channel: "msedge" });
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const events = [];
    await context.route("**/api/analytics/event", route => {
      events.push(route.request().postDataJSON());
      return route.fulfill({ status: 200, headers: { "access-control-allow-origin": "*" }, json: { ok: true } });
    });
    await context.addInitScript(() => localStorage.setItem("jxa_analytics_opt_out", "0"));
    const page = await context.newPage();
    await page.goto(base + "/", { waitUntil: "domcontentloaded" });
    const og = await page.locator('meta[property="og:image"]').getAttribute("content");
    assert.equal(og, await page.locator('meta[name="twitter:image"]').getAttribute("content"));
    const banner = await context.request.get(base + new URL(og).pathname);
    assert.equal(banner.status(), 200);
    assert.equal(banner.headers()["content-type"], "image/jpeg");
    const dimensions = await page.evaluate(async url => {
      const bitmap = await createImageBitmap(await (await fetch(url)).blob());
      return [bitmap.width, bitmap.height];
    }, base + new URL(og).pathname);
    assert.deepEqual(dimensions, [1200,630]);
    const png = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 640;
      canvas.height = 480;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#123456";
      ctx.fillRect(0, 0, 640, 480);
      return canvas.toDataURL("image/png").split(",")[1];
    });
    for (const width of [360,390,414]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto(base + "/gov-resizer.html", { waitUntil: "domcontentloaded" });
      await page.locator("#rw").fill("320");
      await page.locator("#rh").fill("240");
      await page.locator("#rk").fill("30");
      await page.locator("#fi").setInputFiles({ name: "fixture.png", mimeType: "image/png", buffer: Buffer.from(png,"base64") });
      await page.locator("#dl").waitFor();
      const [download] = await Promise.all([page.waitForEvent("download"), page.locator("#dl").click()]);
      assert.equal(download.suggestedFilename(), "resized.jpg");
      const payload = await fs.promises.readFile(await download.path());
      assert(payload.length > 0 && payload.length <= 30 * 1024);
      assert.equal(payload.readUInt16BE(0), 0xffd8);
      assert.deepEqual(await page.locator("#b").evaluate(img => [img.naturalWidth,img.naturalHeight]), [320,240]);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    }
    const campaign = "3531ca53-ea50-4c17-87bf-ce7c53a4f81b";
    await page.goto(base + "/ats-checker.html?utm_source=linkedin&utm_medium=organic_social&utm_campaign=" + campaign, { waitUntil: "load" });
    assert.equal(await page.evaluate(() => window.getCapturedAcquisitionAttribution().utmCampaign), campaign);
    await page.locator("#resume-text").fill("Sample Candidate\nJava Developer\nSkills: Java, Spring Boot, REST APIs, SQL, Git.\nExperience: Built and tested Java services with Spring Boot, SQL database queries and REST API endpoints.\nEducation: Bachelor of Technology.");
    await page.locator("#jd-input").fill("Seeking a Java backend developer to build REST API services using Java and Spring Boot. Required skills: Java, SQL, Git, REST APIs and Spring Boot. Responsibilities include service development, writing unit tests and maintaining database queries.");
    const analytics = page.waitForRequest(request => request.url().endsWith("/api/analytics/event") && request.postDataJSON()?.eventName === "ats_checker_used");
    await page.locator("#run-check-btn").click();
    await analytics;
    await page.locator("#tab-btn-summary").waitFor();
    await page.evaluate(() => window.JobXApplyAnalytics.trackToolUse("ats-checker"));
    assert.equal(events.filter(event => event.eventName === "ats_checker_used").length, 1);
    assert.equal(events.find(event => event.eventName === "ats_checker_used").metadata.campaignId, campaign);
    console.log("PASS local OG/Twitter JPEG, mobile JPEG downloads at 360/390/414 px, browser UTM and single ATS analytics request");
  } finally { await browser.close(); }
})().catch(error => { console.error(error.message); process.exitCode = 1; })
  .finally(() => server.close());

