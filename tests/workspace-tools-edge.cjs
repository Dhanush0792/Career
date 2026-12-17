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
    await context.route(url => url.hostname === "cdnjs.cloudflare.com" || url.hostname === "cdn.jsdelivr.net", async route =>
      route.fulfill({ response: await route.fetch({ timeout: 10000, maxRedirects: 0 }) }));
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
      ["cover-letter", "Cover Letter Studio"], ["tracker", "Application Tracker"], ["ats-checker", "Free ATS resume checker"]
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

    let adminCheck = 0;
    await context.addInitScript(() => localStorage.setItem("jxa_user", JSON.stringify({ role: "admin" })));
    await context.route("**/api/admin/session", route => {
      adminCheck++;
      const status = adminCheck === 1 ? 503 : adminCheck === 3 ? 403 : 200;
      return route.fulfill({ status, json: { ok: status === 200 } });
    });
    await page.goto(base + "/admin/content.html", { waitUntil: "domcontentloaded" });
    const retry = page.getByRole("button", { name: "Retry", exact: true });
    await retry.waitFor();
    assert.equal(adminCheck, 1);
    assert.equal(await page.getByRole("heading", { name: "Features, CMS & SEO" }).isVisible(), false);
    await retry.click();
    await page.getByRole("heading", { name: "Features, CMS & SEO" }).waitFor();
    assert.equal(adminCheck, 2);
    assert.equal(await page.locator("#jxa-admin-loading").count(), 0);
    await page.reload();
    await page.waitForURL("**/dashboard.html");
    assert.equal(adminCheck, 3);
    console.log("PASS admin outage, retry, server verification and later access denial with a cached role");

    await context.route("**/api/admin/users?*", route => {
      const query = new URL(route.request().url()).searchParams;
      const page = Number(query.get("page"));
      const searched = query.get("q") === "Fictional";
      return route.fulfill({ json: {
        ok: true, page, total: searched ? 1 : 26, totalPages: searched ? 1 : 2,
        counts: { pro: 0, suspended: 0 },
        users: [{ id: `fixture-${page}`, name: page === 2 ? "Fictional second page" : "Fictional first page", status: "active" }]
      } });
    });
    await context.route("**/api/admin/users/fixture-2/profile", route => route.fulfill({
      json: { ok: true, user: { nameMasked: "F***", emailMasked: "f***@example.test", status: "active" } }
    }));
    await page.goto(base + "/admin/users.html");
    await page.getByText("26 matching accounts · Page 1 of 2").waitFor();
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await page.getByText("Fictional second page").waitFor();
    await page.getByRole("button", { name: "Inspect", exact: true }).click();
    await page.getByText("f***@example.test").waitFor();
    await page.locator("#userDrawerBackdrop").getByRole("button", { name: "Close" }).click();
    await page.locator("#search-input").fill("Fictional");
    await page.getByText("1 matching account · Page 1 of 1").waitFor();

    let publishedPage = null;
    let pageDraft;
    let publicationRevision = 0;
    await context.route("**/api/admin/public-page?*", async route => {
      if (route.request().method() === "POST") {
        const body = route.request().postDataJSON();
        if (body.action === "draft") pageDraft = body.content;
        if (body.action === "publish") publishedPage = pageDraft;
        if (body.action === "rollback") publishedPage = null;
        publicationRevision++;
      }
      await route.fulfill({ json: { ok: true, revision: String(publicationRevision), draft: pageDraft, published: publishedPage } });
    });
    await context.route(base + "/", route => route.fulfill({ contentType: "text/html",
      body: `<title>${publishedPage?.title || "Original title"}</title><h1 data-published-heading>${publishedPage?.heading || "Original heading"}</h1>`
    }));
    let discovery = { llmsTxt: "# Existing brief", llmsFullTxt: "# Existing full" };
    let maintenance = { active: false, message: "Previous notice" };
    await context.route("**/api/admin/llms-config", async route => {
      if (route.request().method() === "POST") discovery = route.request().postDataJSON();
      await route.fulfill({ json: { ok: true, ...discovery } });
    });
    await context.route("**/api/admin/cms", async route => {
      if (route.request().method() === "POST") maintenance = route.request().postDataJSON().maintenance;
      await route.fulfill({ json: { ok: true, cms: { maintenance } } });
    });
    for (const [file, field] of [["llms.txt", "llmsTxt"], ["llms-full.txt", "llmsFullTxt"]]) {
      await context.route(base + "/" + file, route =>
        route.fulfill({ contentType: "text/plain", body: discovery[field] }));
    }
    await page.goto(base + "/admin/content.html#seo");
    await page.locator("#discovery-brief").fill("# Updated fixture");
    page.once("dialog", dialog => dialog.accept());
    await page.getByRole("button", { name: "Publish discovery files" }).click();
    await page.getByText("Published and verified on the public website.").waitFor();
    assert.equal(discovery.llmsTxt, "# Updated fixture");
    await page.getByRole("button", { name: "Maintenance & CMS" }).click();
    await page.locator("#maint-msg").fill("Maintenance fixture");
    await page.getByRole("button", { name: "Save Maintenance Config" }).click();
    await page.getByText("Maintenance settings published").waitFor();
    assert.equal(maintenance.message, "Maintenance fixture");

    await page.locator("#site-heading").fill("Fixture section heading");
    await page.locator("#site-title").fill("Fixture SEO title");
    assert.equal(await page.locator("#page-publish").isDisabled(), true);
    await page.getByRole("button", { name: "Save draft", exact: true }).click();
    await page.getByText("Draft saved. The public page is unchanged.").waitFor();
    assert.equal(publishedPage, null);
    page.once("dialog", dialog => dialog.accept());
    await page.locator("#page-publish").click();
    await page.getByText("Published content verified on the public page.").waitFor();
    assert.equal(publishedPage.title, "Fixture SEO title");
    page.once("dialog", dialog => dialog.accept());
    await page.locator("#page-rollback").click();
    await page.getByText("Publication saved. Check the public page after rollout.").waitFor();
    assert.equal(publishedPage, null);
    assert.equal(await page.locator("#site-heading").inputValue(), "Fixture section heading");
    console.log("PASS admin draft, publish, observed SEO content, and rollback controls");

    let acquisitionFails = false;
    await context.route("**/api/admin/acquisition?*", route => acquisitionFails
      ? route.fulfill({ status: 503, json: { ok: false } })
      : route.fulfill({ json: { ok: true, summary: { totalRegistrations: 42 } } }));
    await page.goto(base + "/admin/acquisition.html");
    await page.getByText("Analytics are up to date.").waitFor();
    assert.equal(await page.locator("#k-reg").textContent(), "42");
    acquisitionFails = true;
    await page.locator("#btn-refresh-acq").click();
    await page.getByText(/Showing the last results/).waitFor();
    assert.equal(await page.locator("#k-reg").textContent(), "42");
    console.log("PASS admin users pagination and inspection, CMS save, discovery public verification, and stale analytics recovery");
  } finally {
    await browser?.close();
    server.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
