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
    const ctx = await browser.newContext();
    const root = path.resolve("frontend");
    await ctx.route("**/*", route => {
      const url = new URL(route.request().url()), file = path.resolve(root,"."+url.pathname);
      if (url.host === "127.0.0.1:8777" && file.startsWith(root + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()) return route.fulfill({path:file});
      if (url.pathname.startsWith("/api/")) return route.fulfill({json:{ok:true, profile, tier:"free", applications:[]}});
      return route.fulfill({status:200,body:""});
    });
    await ctx.addInitScript(profile => {
      const header = btoa(JSON.stringify({alg:"HS256"}));
      const claims = btoa(JSON.stringify({sub:"fixture",email:"sam@example.test",exp:Math.floor(Date.now()/1000)+3600}));
      localStorage.setItem("jxa_token",header+"."+claims+".fixture");
      localStorage.setItem("jxa_user_email",profile.email);
      localStorage.setItem("jxa_last_active",String(Date.now()));
      localStorage.setItem("jxa_local_profile",JSON.stringify(profile));
    },profile);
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
    await page.emulateMedia({media:"print"});
    assert.equal(await page.locator(".preview-toolbar").isVisible(),false);
    assert.equal(await page.locator("#letter-preview-content").evaluate(el=>getComputedStyle(el).zoom),"1");
    assert((await page.pdf()).subarray(0,4).toString()==="%PDF");
    await page.emulateMedia({media:"screen"});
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
    assert.deepEqual(errors,[]);
  } finally { await browser.close(); }
})().catch(error=>{ console.error(error);process.exitCode=1; });
