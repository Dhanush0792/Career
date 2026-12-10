const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
const { chromium } = require("playwright");

async function main() {
  const root = path.resolve("frontend");
  const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
  const server = http.createServer(async (request, response) => {
    const pathname = new URL(request.url, "http://localhost").pathname;
    const file = path.resolve(root, "." + pathname);
    try {
      if (!file.startsWith(root + path.sep)) throw new Error("Outside fixture root");
      const bytes = await fs.readFile(file);
      response.writeHead(200, { "Content-Type": types[path.extname(file)] || "application/octet-stream" });
      response.end(bytes);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium.launch({ channel: "msedge" });
    const context = await browser.newContext({ viewport: { width: 1366, height: 768 } });
    await context.route(url => (url.origin !== base && url.hostname !== "cdnjs.cloudflare.com" && url.hostname !== "cdn.jsdelivr.net") || url.pathname.startsWith("/api/"), route =>
      route.fulfill({ json: { ok: true, applications: [], profile: null } }));
    await context.addInitScript(() => {
      const payload = btoa(JSON.stringify({
        exp: Math.floor(Date.now() / 1000) + 3600, sub: "fixture", email: "fixture@example.test", role: "authenticated"
      }));
      const header = btoa(JSON.stringify({ alg: "HS256" }));
      localStorage.setItem("jxa_token", [header, payload, "fixture"].join("."));
      localStorage.setItem("jxa_user_email", "fixture@example.test");
      localStorage.setItem("jxa_last_active", String(Date.now()));
    });
    const page = await context.newPage();
    page.on('console', entry => { if (entry.type() === 'error') console.error(entry.text()); });
    for (const [route, heading] of [
      ["profile-setup", "Career Profile"], ["resume-builder", "Resume Studio"],
      ["cover-letter", "Cover Letter Studio"], ["tracker", "Application Tracker"], ["ats-checker", "ATS Checker"]
    ]) {
      await page.goto(base + "/" + route + ".html", { waitUntil: "domcontentloaded" });
      await page.getByRole("heading", { name: heading, exact: true }).first().waitFor();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), route);
      if (route === "cover-letter") {
        const plainText = await page.evaluate(() => {
          const template = document.createElement("template");
          template.innerHTML = buildCoverLetterHtml({ fullName: "Alex <Draft> & Morgan" });
          return !template.content.querySelector("draft") && template.content.textContent.includes("Alex <Draft> & Morgan");
        });
        assert.equal(plainText, true);
      }
    }
    const jd = page.locator("#jd-input");
    const resume = page.locator("#resume-text");
    const analyze = page.locator("#run-check-btn");
    await jd.fill("The ocean is a large body of salt water. Coral reefs support marine biodiversity.");
    await resume.fill("Alex Morgan\nEmail: alex@example.test\nSummary\nSoftware engineer creating applications.\nSkills\nJava, Spring Boot, SQL\nExperience\nSoftware Engineer at Example Systems\n2022 - 2026\nBuilt and maintained Java REST APIs.\nEducation\nBachelor of Science in Computer Science.");
    await analyze.click();
    await page.locator("#jd-error").waitFor();
    await jd.fill("Job Title: Software Engineer\nJob Description\nDevelop enterprise applications with Java and SQL.\nResponsibilities\nBuild and test REST APIs.\nRequired Qualifications\n- Java and Spring Boot.\n- Bachelor's degree in Computer Science.");
    await analyze.click();
    await page.getByText(/Analysis complete/).first().waitFor();
    assert.equal(await analyze.isEnabled(), true);

    const scanPage = await context.newPage();
    await scanPage.setContent('<canvas width="400" height="120"></canvas>');
    await scanPage.locator("canvas").evaluate(canvas => {
      const ink = canvas.getContext("2d");
      ink.font = "24px sans-serif";
      ink.fillText("Fictional scanned resume", 10, 40);
    });
    const scan = await scanPage.pdf();
    await scanPage.close();
    await page.locator("#resume-file-input").setInputFiles({ name: "scan-fixture.pdf", mimeType: "application/pdf", buffer: scan });
    await page.getByText(/Ready: scan-fixture.pdf/).waitFor();
    await analyze.click();
    await page.getByText(/PDF has no selectable text/).waitFor({ timeout: 12000 }).catch(async error => {
      throw new Error(`${error.message} Resume error: ${await page.locator("#resume-error").textContent()}; analysis error: ${await page.locator("#analysis-error").textContent()}`);
    });
    assert.equal(await page.locator("#results-panel").isVisible(), false);
    assert.equal(await analyze.isEnabled(), true);
    console.log("PASS website workspace smoke and ATS valid JD, invalid JD, and image-only PDF");
  } finally {
    await browser?.close();
    server.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
