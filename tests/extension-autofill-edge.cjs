const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { chromium } = require("playwright");

async function main() {
  const extension = path.resolve(process.env.JXA_EXTENSION_DIR || "extension");
  const profileDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "jxa-edge-"));
  const context = await chromium.launchPersistentContext(profileDirectory, {
    channel: process.env.JXA_BROWSER_CHANNEL || "msedge", headless: false,
    args: ["--disable-extensions-except=" + extension, "--load-extension=" + extension]
  });
  try {
    const worker = context.serviceWorkers()[0] || await context.waitForEvent("serviceworker", { timeout: 10000 });
    const url = "https://job-boards.greenhouse.io/example/jobs/100";
    const page = await context.newPage();
    await context.route(url, route => route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><meta charset="utf-8"><title>Application fixture</title>
      <style>body{font:16px system-ui;margin:32px}label{display:block;margin:10px 0}[hidden]{display:none!important}fieldset{width:430px}</style>
      <h1>Fictional application fixture</h1>
      <script type="application/ld+json">{"@context":"https://schema.org","@type":"JobPosting","title":"Software Engineer","hiringOrganization":{"name":"Example Systems"},"description":"Job description: Build internal tools. Requirements: Java and a bachelor's degree."}</script>
      <form id="application">
        <label>First Name <input id="first_name"></label>
        <label>Last Name <input id="last_name"></label>
        <label>Email <input type="email" value="existing@example.test"></label>
        <label>Location (City) <input role="combobox" aria-controls="cities"></label><div id="cities" role="listbox"></div>
        <fieldset><legend>Education</legend>
          <label>School <input role="combobox" aria-controls="schools"></label><div id="schools" role="listbox"></div>
          <label id="custom" hidden>Other school <input></label>
          <label>Degree <select><option value="">Select</option><option>Bachelor of Science</option></select></label>
          <label>Start date month <select id="start_month"><option value="">Select</option><option>Aug</option></select></label>
          <label>Start date year <input id="start_year" type="number"></label>
          <label>End date month <select id="end_month"><option value="">Select</option><option>June</option></select></label>
          <label>End date year <input id="end_year" type="number"></label>
          <label>Start date <input id="start_combined" type="month"></label>
        </fieldset>
        <label>Photo <input type="file" accept="image/*"></label>
        <label>Transcripts <input type="file"></label>
        <label>Resume <input id="resume" type="file" accept=".pdf"></label>
        <label>Cover letter <input id="cover_letter" type="file" accept=".pdf"></label>
        <label>Cover letter <textarea id="letter"></textarea></label>
        <label>Current CTC <input id="ctc"></label>
        <label>What are your annual salary expectations in INR? <input id="expected"></label>
        <label>What is your current Notice Period? <input id="notice" type="number"></label>
        <label>Please fill out your current residence address <textarea id="residence"></textarea></label>
        <label>Will you need sponsorship? <input id="sponsor"></label>
        <button>Submit</button>
      </form>
      <script>
        window.submissions = 0;
        window.typed = [];
        document.querySelector("form").onsubmit = event => { event.preventDefault(); window.submissions++; };
        document.querySelector("#first_name").addEventListener("input", event => typed.push(event.target.value));
        for (const input of document.querySelectorAll('[role=combobox]')) {
          input.addEventListener("input", () => {
            const list = document.getElementById(input.getAttribute("aria-controls"));
            list.replaceChildren();
            const label = list.id === "cities" && input.value === "Bengaluru" ? "Bangalore, Karnataka, India"
              : list.id === "schools" && input.value === "Other" ? "Other" : "";
            if (!label) return;
            const option = document.createElement("div");
            option.role = "option";
            option.textContent = label;
            option.onclick = () => {
              input.value = label;
              list.replaceChildren();
              if (label === "Other") document.querySelector("#custom").hidden = false;
            };
            if (list.id === "cities") {
              const unrelated = document.createElement("div");
              unrelated.role = "option";
              unrelated.textContent = "Bangalore, California, United States";
              unrelated.onclick = () => { input.value = unrelated.textContent; };
              list.append(unrelated);
            }
            list.append(option);
          });
        }
      </script>`
    }));
    await page.goto(url);
    const forbiddenProfileRead = await worker.evaluate(async url => {
      const tab = (await chrome.tabs.query({})).find(item => item.url === url);
      const [result] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: async () => ({
          profile: await chrome.runtime.sendMessage({ type: "jobxapply:getProfile" }),
          canReadStorage: await chrome.storage?.local?.get().then(() => true, () => false) ?? false
        })
      });
      return result.result;
    }, url);
    assert.deepEqual(forbiddenProfileRead.profile, { ok: false, error: "Forbidden from content script" });
    assert.equal(forbiddenProfileRead.canReadStorage, false);
    console.log("PASS content context cannot retrieve full profile");
    const screenshot = async name => {
      if (process.env.JXA_ARTIFACTS) await page.screenshot({
        path: path.join(process.env.JXA_ARTIFACTS, name), fullPage: true
      });
    };
    await screenshot("autofill-fixture-before.png");
    const send = message => worker.evaluate(async ({ url, message }) => {
      const tab = (await chrome.tabs.query({})).find(candidate => candidate.url === url);
      return chrome.tabs.sendMessage(tab.id, { expectedUrl: url, ...message }, { frameId: 0 });
    }, { url, message });
    const profile = {
      fullName: "Alex Robin Morgan", firstName: "Alex", lastName: "Morgan", city: "Bengaluru", state: "Karnataka", country: "India", address: "8 Example Street", noticePeriodDays: "30 days", currentFixedSalary: "450,000", expectedFixedSalary: "4", expectedSalaryCurrency: "INR",
      eduGrad_college: "Example Institute",
      educationEntries: [{ institution: "Example Institute", degree: "Bachelor of Science", startDate: "2021-08", endDate: "2025" },
        { institution: "Example High School", degree: "Secondary school" }]
    };
    const start = performance.now();
    const result = await send({ type: "jobxapply:applyAutofill", profile });
    const elapsedMs = Math.round(performance.now() - start);
    assert.equal(result.ok, true);
    assert.equal(result.filledCount, 12);
    assert.equal(result.results.some(item => /^(?:Photo|Transcripts)$/.test(item.field)), false);
    assert.equal(await page.locator("#start_combined").inputValue(), "2021-08");
    assert.equal(await page.locator("#ctc").inputValue(), "450000");
    assert.equal(await page.locator("#expected").inputValue(), "");
    const salaryField = "What are your annual salary expectations in INR?";
    const salaryIndex = result.results.findIndex(item => item.field === salaryField);
    assert.equal((await send({ type: "jobxapply:focusReviewField", index: salaryIndex, field: salaryField })).ok, true);
    assert.equal(await page.evaluate(() => document.activeElement.id), "expected");
    assert.equal(await page.locator("#notice").inputValue(), "30");
    assert.equal(await page.locator("#residence").inputValue(), "8 Example Street");
    assert.deepEqual(result.results.slice(0, 4).map(item => item.field), ["First Name", "Last Name", "Email", "Location (City)"]);
    for (const [selector, value] of [
      ["#first_name", "Alex"], ["#last_name", "Morgan"], ["[type=email]", "existing@example.test"],
      ["[aria-controls=cities]", "Bangalore, Karnataka, India"], ["#custom input", "Example Institute"],
      ["label:has-text('Degree') select", "Bachelor of Science"], ["#start_month", "Aug"],
      ["#start_year", "2021"], ["#end_month", ""], ["#end_year", "2025"], ["#sponsor", ""]
    ]) assert.equal(await page.locator(selector).inputValue(), value, selector);
    assert.ok(await page.evaluate(() => typed.some(value => value.length > 0 && value.length < 4)));
    assert.equal((await send({ type: "jobxapply:applyAutofill", profile })).filledCount, 0);
    await page.locator("#end_month").selectOption({ label: "June" });
    const reviewed = await send({ type: "jobxapply:getCorrections" });
    assert.equal(reviewed.results.find(item => item.field === "End date month").status, "answered-manually");
    assert.equal(reviewed.answers.length, 0);
    const drag = page.locator("#jxa-pill-drag");
    await drag.waitFor();
    const bar = page.locator("#jxa-floating-fill-pill");
    const before = await bar.boundingBox();
    await drag.press("ArrowLeft");
    assert.ok((await bar.boundingBox()).x < before.x);


    const { buildCoverLetterPdf } = await import("../extension/resume-pdf-builder.js");
    const bytes = buildCoverLetterPdf("Alex Morgan · candidate@example.test\n\nThis is a fictional cover letter.");
    assert.equal(Buffer.from(bytes).subarray(0, 8).toString(), "%PDF-1.4");
    const fileData = Buffer.from(bytes).toString("base64");
    const attach = fileName => send({ type: "jobxapply:injectResumeFile", documentKind: "cover-letter", fileData, fileName });
    assert.equal((await attach("Test_Cover.pdf")).ok, true);
    assert.equal(await page.locator("#resume").evaluate(el => el.files.length), 0);
    assert.equal(await page.locator("#cover_letter").evaluate(el => el.files[0].name), "Test_Cover.pdf");
    assert.equal((await attach("Replace.pdf")).ok, false);
    assert.equal((await send({ type: "jobxapply:insertCoverLetter", text: "Fictional draft" })).ok, true);
    assert.equal(await page.locator("#letter").inputValue(), "Fictional draft");
    assert.equal((await send({ type: "jobxapply:insertCoverLetter", text: "Replacement" })).ok, false);
    assert.equal(await page.evaluate(() => submissions), 0);
    await screenshot("autofill-fixture-after.png");
    await page.reload();
    await page.locator("#end_year").evaluate(el => el.addEventListener("change", () => {
      document.querySelector("[aria-controls=cities]").value = "";
    }));
    const changed = await send({ type: "jobxapply:applyAutofill", profile });
    assert.equal(changed.filledCount, 11);
    assert.equal(changed.results.find(item => item.field === "Location (City)").status, "portal-reset");
    const explicit = await send({ type: "jobxapply:applyAutofill", profile: { ...profile, expectedFixedSalary: "4 LPA" } });
    assert.equal(explicit.ok, true);
    assert.equal(await page.locator("#expected").inputValue(), "400000");
    await worker.evaluate(async profile => {
      const realFetch = globalThis.fetch;
      globalThis.restoreFixtureFetch = () => { globalThis.fetch = realFetch; };
      globalThis.fetch = async (input, options) => {
        const endpoint = new URL(typeof input === "string" ? input : input.url);
        const json = body => new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" } });
        if (endpoint.pathname.endsWith("/usage/autofill/authorize")) {
          return json({ ok: true, operationId: JSON.parse(options.body).operationId, tier: "free" });
        }
        if (endpoint.pathname.endsWith("/usage/autofill/complete")) return json({ ok: true });
        if (endpoint.pathname.endsWith("/tracker")) {
          if (options?.method === "POST") {
            globalThis.fixtureTrackerPost = JSON.parse(options.body).applications;
            return json({ ok: true });
          }
          return json({ applications: [] });
        }
        return new Response(null, { status: 503 });
      };
      await chrome.storage.local.set({ jobxapplyProfile: profile, jobxapplyToken: "fixture-only-session" });
    }, profile);
    await page.reload();
    await page.locator("#jxa-pill-drag").waitFor();
    await page.locator("#jxa-floating-fill-pill").click();
    await page.waitForFunction(() => document.getElementById("jxa-pill-text")?.textContent?.includes("12 filled"));
    assert.equal(await page.locator("#first_name").inputValue(), "Alex");
    assert.equal(await page.evaluate(() => submissions), 0);
    const trackerRecord = await worker.evaluate(async () => {
      for (let attempt = 0; attempt < 40 && !globalThis.fixtureTrackerPost?.length; attempt++) {
        await new Promise(resolve => setTimeout(resolve, 50));
      }
      return globalThis.fixtureTrackerPost?.[0];
    });
    assert.equal(trackerRecord?.company, "Example Systems");
    assert.equal(trackerRecord?.status, "preparing");
    await worker.evaluate(async () => {
      await chrome.storage.local.remove(["jobxapplyToken", "jobxapplyApplications"]);
      globalThis.restoreFixtureFetch();
    });
    const { getPortalRule } = await import("../extension/shared.js");
    for (const [address, portal] of [
      ["https://jobs.ashbyhq.com/example/job/application", "Ashby"],
      ["https://apply.workable.com/example/j/TEST/apply/", "Workable"],
      ["https://example.recruitee.com/o/engineer/c/new", "Recruitee"],
      ["https://example.na.teamtailor.com/jobs/42/applications/new", "Teamtailor"],
      ["https://example.jobs.personio.de/job/42", "Personio"],
      ["https://example.breezy.hr/p/42/apply", "Breezy HR"],
      ["https://jobs.jobvite.com/example/job/42/apply", "Jobvite"],
      ["https://example.fa.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX/job/42", "Oracle Recruiting"],
      ["https://career5.successfactors.eu/career?company=example", "SAP SuccessFactors"],
      ["https://company.bamboohr.com/careers/42", "BambooHR"],
      ["https://ats.rippling.com/example/jobs/42", "Rippling"],
      ["https://example.taleo.net/careersection/1/jobdetail.ftl", "Taleo"],
      ["https://apply.workable.com.example.test/jobs/42", "Unknown"],
      ["https://example.test/jobs/42?next=https://apply.workable.com", "Unknown"],
      ["https://example.oraclecloud.com/console", "Unknown"]
    ]) assert.equal(getPortalRule(address).portal, portal, address);
    for (const address of ["https://apply.workable.com/example/j/TEST/apply/", "https://careers.example.test/opening/42"]) {
      const workable = address.includes("workable.com");
      await context.route(address, route => route.fulfill({ contentType: "text/html", body: `
        <title>Candidate application</title>
        <form id="newsletter"><label>Name <input></label><label>Email <input type="email"></label></form>
        <section role="form" aria-label="Candidate application">
          <label>First name <input autocomplete="given-name"></label>
          <label>Last name <input autocomplete="family-name"></label>
          <label>Email <input autocomplete="email"></label>
          <label>City <input autocomplete="address-level2"></label>
          <label>Address (Optional) <input id="address"></label>
          ${workable ? `<div class="education-entry">
            <label>School <input id="workable-school"></label>
            <label>Degree <input id="workable-degree"></label>
            <label>Start date <input id="workable-start" placeholder="MM/YYYY"></label>
          </div>
          <div><span>Experience (Optional)</span><button type="button" onclick="this.parentElement.innerHTML = '<section data-employment-entry><label>Company <input id=workable-employer></label><label>Title <input id=workable-role></label></section>'">+ Add</button></div>` : ""}
        </section>
      ` }));
      await page.goto(address);
      const answer = await worker.evaluate(async ({ address, profile }) => {
        const tab = (await chrome.tabs.query({})).find(item => item.url === address);
        return chrome.tabs.sendMessage(tab.id, { type: "jobxapply:applyAutofill", expectedUrl: address, profile });
      }, { address, profile: { ...profile, address: "", email: "candidate@example.test",
        city: "Bengaluru, India", state: "Karnataka", country: "India",
        experienceList: [{ organization: "Example Systems", role: "Developer" }] } });
      assert.equal(answer.filledCount, workable ? 10 : 4, JSON.stringify(answer));
      if (workable) {
        assert.equal(await page.locator("#workable-start").inputValue(), "08/2021");
        assert.equal(await page.locator("#workable-employer").inputValue(), "Example Systems");
      }
      assert.equal(await page.locator("#address").inputValue(), workable ? "Bengaluru, Karnataka, India" : "");
      assert.equal(await page.locator("[autocomplete=given-name]").inputValue(), "Alex");
      assert.equal(await page.locator("[autocomplete=address-level2]").inputValue(), "Bengaluru");
      assert.equal(await page.locator("#newsletter input[type=email]").inputValue(), "");
    }
    const sidebar = await context.newPage();
    const extensionId = new URL(worker.url()).host;
    await sidebar.addInitScript(() => {
      if (!globalThis.chrome?.runtime?.sendMessage) return;
      const send = chrome.runtime.sendMessage.bind(chrome.runtime);
      chrome.runtime.sendMessage = (message, ...args) => {
        if (message?.type === "jobxapply:getApplicationState" && globalThis.fixtureOutcome) {
          return Promise.resolve({ outcome: globalThis.fixtureOutcome });
        }
        if (["jobxapply:authorizeUsage", "jobxapply:completeUsage"].includes(message?.type)) {
          return Promise.resolve({ ok: true });
        }
        return send(message, ...args);
      };
    });
    await worker.evaluate(profile => chrome.storage.local.set({ jobxapplyProfile: { ...profile, willingToTravel: true } }), profile);
    await sidebar.goto(`chrome-extension://${extensionId}/sidepanel.html`);
    await sidebar.getByRole("button", { name: "Prepare application" }).waitFor();
    assert.equal(await sidebar.getByRole("tab", { name: "Resumes" }).count(), 0);
    await sidebar.getByRole("button", { name: "Use an existing resume" }).click();
    assert.ok(await sidebar.locator("#spExistingPdf").isVisible());
    assert.equal(await sidebar.locator("#spAttachReviewedBtn").count(), 0);
    assert.equal(await sidebar.locator("#spExistingPdf").evaluate(el => el.closest('[role="tabpanel"]').id), "dashboardView");
    await sidebar.setViewportSize({ width: 380, height: 580 });
    assert.equal(await sidebar.locator("#spPreviewBeforeAttach").isVisible(), true);
    await sidebar.locator("#spCoverLetterOutput").fill("Fictional cover letter.");
    await sidebar.locator("#spPreviewCoverBtn").click();
    assert.equal(await sidebar.getByRole("dialog").isVisible(), true);
    assert.equal(await sidebar.locator("#spPreviewLetter").inputValue(), "Fictional cover letter.");
    await sidebar.getByRole("dialog").getByRole("button", { name: "Close" }).click();
    assert.equal(await sidebar.getByRole("dialog").isVisible(), false);
    assert.ok(await sidebar.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.equal(await sidebar.locator("#spMatchOptions").evaluate(node => node.open), false);
    await sidebar.getByRole("button", { name: "Add job details" }).click();
    assert.equal(await sidebar.locator("#spManualRole").evaluate(node => node === document.activeElement), true);
    await sidebar.locator("#spManualRole").fill("Retail assistant");
    await sidebar.locator("#spManualJdInput").fill("Requirements\n- Must be willing to travel.\n- Must join within 15 days.");
    await sidebar.locator("#spApplyManualJdBtn").click();
    await sidebar.getByRole("button", { name: "Check match" }).click();
    await sidebar.getByText("Required conditions not met", { exact: true }).waitFor();
    assert.match(await sidebar.locator("#spMatchScoreBadge").textContent(), /50%/);
    assert.match(await sidebar.locator("#spMatchSkillsSummary").textContent(), /100% of identified requirements assessed/);
    await sidebar.emulateMedia({ reducedMotion: "reduce" });
    await sidebar.evaluate(() => {
      globalThis.fixtureOutcome = {
        ok: true, filledCount: 12,
        results: [{ field: "Location", required: true, status: "no-matching-option" }]
      };
    });
    await sidebar.locator("#spRefreshJobBtn").click();
    await sidebar.locator("#reviewTitle").waitFor();
    assert.match(await sidebar.locator("#spReviewTitleHint").textContent(), /1 required field/);
    assert.ok(await sidebar.locator("#finishTitle").isVisible());
    await sidebar.waitForFunction(() => document.activeElement?.id === "reviewTitle");
    assert.equal(await sidebar.locator("#spCopilotReviewCard").evaluate(node => getComputedStyle(node).animationName), "none");
    for (const width of [320, 380, 560]) {
      await sidebar.setViewportSize({ width, height: 768 });
      assert.ok(await sidebar.locator(".sp-main").evaluate(node => node.scrollWidth <= node.clientWidth));
    }
    if (process.env.JXA_ARTIFACTS) {
      await sidebar.setViewportSize({ width: 380, height: 768 });
      await sidebar.screenshot({ path: path.join(process.env.JXA_ARTIFACTS, "jobxapply-apply-review.png") });
    }
    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${extensionId}/popup.html`);
    await popup.locator("#popupConnection[data-connected]").waitFor();
    assert.ok(await popup.locator("#popupConnection").isVisible());
    assert.equal(await popup.locator("#autofillView details").evaluate(node => node.open), false);
    if (process.env.JXA_ARTIFACTS) {
      await popup.setViewportSize({ width: 380, height: 580 });
      await popup.screenshot({ path: path.join(process.env.JXA_ARTIFACTS, "jobxapply-popup.png") });
    }
    console.log(JSON.stringify({ browser: await worker.evaluate(() => navigator.userAgent), elapsedMs, result }, null, 2));
  } finally {
    await context.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
