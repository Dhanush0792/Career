const assert = require("node:assert/strict");
const fs = require("node:fs");
const planCatalog = require("../backend/plan-catalog.js");

// 1. Authoritative marketing context exists and matches plan-catalog.js
const pm = fs.readFileSync(".agents/product-marketing.md", "utf8");
assert.ok(pm.includes("12 Resume templates"), "product-marketing.md must state 12 Free resume templates");
assert.ok(pm.includes("All 16 Resume templates"), "product-marketing.md must state 16 Pro resume templates");
assert.equal(planCatalog.PLAN_CATALOG.free.limits.resumeTemplates.length, 12);
assert.equal(planCatalog.PLAN_CATALOG.pro.limits.resumeTemplates.length, 16);
assert.equal(planCatalog.PLAN_CATALOG.pro.amountInr, 199);

// 2. Pricing, Index, About, Onboarding, Features, Tools, llms-full accuracy
const pricing = fs.readFileSync("frontend/pricing.html", "utf8");
assert.ok(pricing.includes("12 resume templates"), "pricing.html must reflect 12 Free resume templates");
assert.ok(pricing.includes("All 16 resume templates"), "pricing.html must reflect 16 Pro resume templates");
assert.ok(!pricing.includes("2 resume (F01, E01)"), "pricing.html must not contain stale 2 resume claim");
assert.ok(pricing.includes('"@type": "Offer"'), "pricing.html must include Offer JSON-LD");

const indexHtml = fs.readFileSync("frontend/index.html", "utf8");
assert.ok(indexHtml.includes("16 resume &amp; 10 cover letter templates"), "index.html must state 16 resume templates");
assert.ok(indexHtml.includes("<b>16 + 10</b>"), "index.html stats must show 16 + 10");
assert.ok(!indexHtml.includes('href="resume-builder.html"'), "index.html public cards must link to resume-builder-info.html");
assert.ok(indexHtml.includes("linkedin.com/company/jobxapply"), "index.html Organization.sameAs must include LinkedIn");

const about = fs.readFileSync("frontend/about.html", "utf8");
assert.ok(!about.includes("10 ATS-standard LaTeX templates"), "about.html must not contain stale 10-template claim");

const onboarding = fs.readFileSync("frontend/onboarding.html", "utf8");
assert.ok(!onboarding.includes("Unlimited 1-click autofills"), "onboarding.html must not frame unlimited autofill as Pro-only");

const features = fs.readFileSync("frontend/features.html", "utf8");
assert.ok(!features.includes("AI cover letter creator"), "features.html must not claim AI cover letter");
assert.ok(!features.includes("Ready to deploy?"), "features.html must not contain terminal jargon");

const tools = fs.readFileSync("frontend/tools.html", "utf8");
assert.ok(!tools.includes("AI Utilities"), "tools.html must not claim AI Utilities");
assert.ok(!tools.includes("verified market percentiles"), "tools.html must not claim verified market percentiles");
assert.ok(tools.includes("gov-resizer.html"), "tools.html must surface gov-resizer.html");

// 3. Public guides/tools must link to *-info.html instead of noindex workspace pages
for (const file of [
  "frontend/gov-ssc-cgl.html",
  "frontend/gov-ibps-po.html",
  "frontend/roadmap-software-engineer.html",
  "frontend/roadmap-data-scientist.html",
  "frontend/tools.html",
  "frontend/contact.html"
]) {
  const html = fs.readFileSync(file, "utf8");
  assert.ok(!/href="(resume-builder|cover-letter|tracker)\.html"/.test(html), `${file} must not link to noindex workspace page`);
}

// 4. *-info.html indexability & ats-checker INR currency & sitemap lastmod
for (const info of ["frontend/autofill-lab-info.html", "frontend/cover-letter-info.html", "frontend/resume-builder-info.html"]) {
  const html = fs.readFileSync(info, "utf8");
  assert.ok(html.includes('name="robots" content="index, follow"'), `${info} must have index, follow robots meta`);
}
const ats = fs.readFileSync("frontend/ats-checker.html", "utf8");
assert.ok(!ats.includes('"priceCurrency": "USD"'), "ats-checker.html must use INR currency");
const sitemap = fs.readFileSync("frontend/sitemap.xml", "utf8");
assert.ok(sitemap.includes("<lastmod>"), "sitemap.xml must include <lastmod>");
const llmsFull = fs.readFileSync("frontend/llms-full.txt", "utf8");
assert.ok(llmsFull.includes("12 resume templates") && llmsFull.includes("16 resume templates"), "llms-full.txt must document 12/16 template counts");

// 5. Phase 2 & Phase 4 guards
const dbJs = fs.readFileSync("backend/db.js", "utf8");
assert.ok(dbJs.includes("environment = $3"), "db.js analytics_events query must isolate environment");
const shellJs = fs.readFileSync("frontend/shared-shell.js", "utf8");
assert.ok(shellJs.includes("localStorage.getItem('jxa_analytics_opt_out') !== '0'"), "JobXApplyTrackFunnel must enforce explicit consent");
const settingsHtml = fs.readFileSync("frontend/settings.html", "utf8");
assert.ok(settingsHtml.includes('id="marketing-opt-in"') && settingsHtml.includes('id="marketing-opt-out"'));
assert.ok(!settingsHtml.includes('id="chk-settings-marketing"'), "A stale local toggle must not show conflicting consent");

console.log("PASS marketing-closure regression suite (Phase 1-5 claims, links, schema, consent, environment isolation)");
