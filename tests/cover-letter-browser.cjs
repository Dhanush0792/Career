const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const { AxeBuilder } = require("@axe-core/playwright");
const profile = {fullName:"Sam Taylor",email:"sam@example.test",phone:"+91 12345 67890",targetRole:"Finance Analyst",
  experienceList:[{role:"Finance Analyst",organization:"Example Office",current:true,bullets:["Reconciled monthly accounts."]}]};
(async () => {
  const browser = await chromium.launch({channel:"msedge"});
  try {
    const root = path.resolve("frontend");
    let cloudProfile = { ...profile }, revision = 1, rejectWrites = false;
    async function browserContext() {
      const context = await browser.newContext();
      await context.route("**/*", route => {
        const url = new URL(route.request().url()), file = path.resolve(root, "." + url.pathname);
        if (url.host === "127.0.0.1:8777" && file.startsWith(root + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()) return route.fulfill({path:file});
        if (url.hostname === "cdn.jsdelivr.net" && url.pathname.includes("/dompurify@")) {
          return route.fetch({ timeout: 10000, maxRedirects: 0 }).then(response => route.fulfill({ response }));
        }
        if (url.pathname === "/api/profile") {
          const state = () => ({ profile: cloudProfile, profiles: { default: cloudProfile }, activeProfileId: "default", version: revision, tier: "free", origin: "server" });
          if (route.request().method() === "POST") {
            const incoming = route.request().postDataJSON();
            if (rejectWrites || incoming.expectedVersion !== revision) {
              return route.fulfill({status:409,json:{ok:false,code:"PROFILE_CONFLICT"}});
            }
            cloudProfile = incoming.profiles.default;
            revision++;
            return route.fulfill({json:{ok:true,state:state()}});
          }
          return route.fulfill({json:state()});
        }
        if (url.pathname.startsWith("/api/")) return route.fulfill({json:{ok:true, profile, tier:"free", applications:[]}});
        return route.fulfill({status:200,body:""});
      });
      await context.addInitScript(profile => {
        const header = btoa(JSON.stringify({alg:"HS256"}));
        const claims = btoa(JSON.stringify({sub:"fixture",email:"sam@example.test",exp:Math.floor(Date.now()/1000)+3600}));
        localStorage.setItem("jxa_token",header+"."+claims+".fixture");
        localStorage.setItem("jxa_user_email",profile.email);
        localStorage.setItem("jxa_last_active",String(Date.now()));
      },profile);
      return context;
    }
    const ctx = await browserContext();
    const page = await ctx.newPage();
    page.setDefaultTimeout(6000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    for (const [width,height] of [[1366,768],[1440,900],[1920,1080],[390,844]]) {
      await page.setViewportSize({width,height});
      await page.goto("http://127.0.0.1:8777/cover-letter.html");
      await page.locator("#intake-cl-company").fill("Example Employer");
      await page.locator('[data-cl-act="generate"]').click();
      const paper = page.locator("#letter-preview-content");
      await page.getByText("I reconciled monthly accounts.",{exact:false}).first().waitFor();
      await page.waitForFunction(() => document.querySelector("#cl-editor-sync-status")?.textContent.includes("synced to cloud") ||
        JSON.parse(localStorage.getItem("jxa_local_state") || "{}").profile?.coverLetterDrafts?.length === 1);
      assert.equal(cloudProfile.coverLetterDrafts.length,1);
      await page.waitForFunction(() => {
        const port = document.querySelector("#tab-rich");
        const sheet = document.querySelector("#letter-preview-content");
        const paper = sheet.getBoundingClientRect(), frame = port.getBoundingClientRect();
        return paper.width > 0 && paper.left >= frame.left && paper.right <= frame.right + 1 && port.scrollWidth <= port.clientWidth + 1;
      });
      assert(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
      const toolbar = await new AxeBuilder({page}).include(".preview-toolbar").analyze();
      assert.deepEqual(toolbar.violations.filter(item=>["critical","serious"].includes(item.impact)).flatMap(item=>item.nodes.map(n=>[item.id,n.target,n.failureSummary])),[]);
      const before = await paper.evaluate(el=>el.getBoundingClientRect().width);
      await page.locator('[data-cl-act="zoomOut"]').click();
      assert(await paper.evaluate(el=>el.getBoundingClientRect().width) < before);
      await page.locator('[data-cl-act="zoomFit"]').click();
      await page.locator('[data-cl-act="zoomIn"]').click();
      assert(await paper.evaluate(el=>el.getBoundingClientRect().width) > before);
      await page.locator('[data-cl-act="zoomFit"]').click();
      await paper.evaluate(el=>el.insertAdjacentText("beforeend"," Edited in browser."));
      assert((await paper.textContent()).includes("Edited in browser."));
      assert.match(await page.locator("#latex-code-content").textContent(),/reconciled monthly accounts/);
      if (width === 390 || width === 1366) await page.locator("#preview-card").screenshot({path:path.join(require("os").tmpdir(),"jxa-cover-letter-"+width+".png")});
      console.log("PASS cover letter fit, zoom, editing and LaTeX",width);
    }
    await page.evaluate(() => window.dispatchEvent(new Event("beforeprint")));
    await page.emulateMedia({media:"print"});
    assert.equal(await page.locator(".preview-toolbar").isVisible(),false);
    assert.equal(await page.getByRole("heading",{name:"Cover Letter Studio"}).isVisible(),false);
    assert.match(await page.locator("#cl-print-letter").innerText(), /reconciled monthly accounts/);
    const pdf = await page.pdf();
    assert(pdf.subarray(0,4).toString()==="%PDF");
    assert.equal([...pdf.toString("latin1").matchAll(/\/Type\s*\/Page\b/g)].length, 1);
    await page.emulateMedia({media:"screen"});
    const otherContext = await browserContext();
    const other = await otherContext.newPage();
    await other.goto("http://127.0.0.1:8777/cover-letter.html");
    await other.getByRole("button",{name:"Saved Cover Letters",exact:true}).click();
    assert.equal(await other.locator(".cl-saved-card").count(),1);
    await other.getByRole("button",{name:"Edit",exact:true}).click();
    await other.getByText("I reconciled monthly accounts.",{exact:false}).first().waitFor();
    rejectWrites = true;
    await other.locator("#letter-preview-content").press("End");
    await other.locator("#letter-preview-content").press("X");
    await other.waitForFunction(() => document.querySelector("#jxa-ws-sync-text")?.textContent === "Sync conflict");
    await other.evaluate(() => document.dispatchEvent(new Event("jobxapply:offline")));
    assert.equal(await other.locator("#jxa-ws-sync-text").textContent(),"Sync conflict");
    rejectWrites = false;
    await otherContext.close();
    console.log("PASS cloud draft reopening on a fresh browser, deduplication and conflict status");
    await page.setViewportSize({width:1366,height:768});
    await page.goto("http://127.0.0.1:8777/ats-checker.html");
    await page.locator("#jd-input").fill("Job Title: Fashion Designer\nResponsibilities\nDesign garments and prepare production samples.\nRequired Skills\nGarment draping\nEducation\nBachelor's degree in Fashion Design.");
    await page.locator("#resume-text").fill("Sam Taylor\nsam@example.test\nSkills\nJava\nEducation\nB.Tech in Electronics and Communication Engineering\nExample College");
    await page.locator("#run-check-btn").click();
    const evidence = page.getByRole("button",{name:"Review qualification evidence"}).first();
    await evidence.waitFor();
    assert.equal(await evidence.evaluate(el=>getComputedStyle(el).backgroundColor),"rgb(237, 235, 255)");
    await evidence.click();
    assert(await page.locator("details[id^=ats-detail-][open]").count() > 0);
    await page.goto("http://127.0.0.1:8777/profile-setup.html");
    await page.getByRole("button",{name:"Employment & skills"}).click();
    const employment = page.locator("#career-record-editor");
    await employment.locator(".career-record-checkbox input").first().waitFor({state:"attached"});
    const dimensions = await employment.locator(".career-record-checkbox input").first().evaluate(el=>[getComputedStyle(el).width,getComputedStyle(el).height]);
    assert.deepEqual(dimensions,["18px","18px"]);
    const removal = employment.getByRole("button",{name:"Remove employment record"}).first();
    assert.equal(await removal.evaluate(el=>getComputedStyle(el).backgroundColor),"rgb(255, 245, 246)");
    console.log("PASS ATS evidence control and employment checkbox and removal styling");
    await page.goto("http://127.0.0.1:8777/resume-builder.html");
    await page.getByRole("button",{name:"Create resume",exact:true}).click();
    await page.getByRole("button",{name:"Edit résumé",exact:true}).click();
    const sectionMenu = page.locator("#resume-section-menu");
    assert(await sectionMenu.evaluate(el=>document.activeElement===el));
    await sectionMenu.selectOption("acc-experience");
    assert(await page.locator("#acc-experience").evaluate(el=>el.classList.contains("open")));
    assert(!await page.locator("#acc-basics").evaluate(el=>el.classList.contains("open")));
    await page.getByRole("button",{name:"More",exact:false}).filter({hasText:"More"}).first().click();
    assert(await page.getByRole("button",{name:"Fill missing from profile"}).isVisible());
    console.log("PASS résumé edit shortcut, section selection and profile actions");
    assert.deepEqual(errors,[]);
  } finally { await browser.close(); }
})().catch(error=>{ console.error(error);process.exitCode=1; });
