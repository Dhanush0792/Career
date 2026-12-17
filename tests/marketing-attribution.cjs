const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const vm = require("node:vm");
const attribution = readFileSync("frontend/assets/js/attribution.js", "utf8");
const analytics = readFileSync("frontend/assets/js/analytics.js", "utf8");

function browser({ consent, globalPrivacyControl = false }) {
  const entries = new Map(consent ? [["jxa_analytics_opt_out", "0"]] : []);
  const requests = [];
  const localStorage = {
    getItem: key => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, value),
    removeItem: key => entries.delete(key)
  };
  const navigator = { globalPrivacyControl };
  const location = new URL("https://jobxapply.netlify.app/ats-checker.html?utm_source=linkedin&utm_medium=organic_social&utm_campaign=career_switch");
  const document = { referrer: "", title: "ATS", readyState: "complete" };
  const window = { localStorage, navigator, location };
  const ctx = vm.createContext({ window, navigator, document, localStorage, URL, URLSearchParams,
    fetch: async (_url, options) => { requests.push(JSON.parse(options.body)); } });
  vm.runInContext(attribution, ctx);
  vm.runInContext(analytics, ctx);
  window.JobXApplyAnalytics.trackToolUse("ats-checker");
  window.JobXApplyAnalytics.trackToolUse("ats-checker");
  return { window, requests };
}

const active = browser({ consent: true });
assert.equal(active.window.getCapturedAcquisitionAttribution().utmCampaign, "career_switch");
assert.deepEqual(active.requests.map(item => item.eventName), ["page_view", "ats_checker_used"]);
assert.equal(active.requests[1].metadata.featureKey, "ats-checker");
assert.equal(browser({ consent: false }).requests.length, 0);
const privateBrowser = browser({ consent: true, globalPrivacyControl: true });
assert.equal(privateBrowser.requests.length, 0);
assert.equal(privateBrowser.window.getCapturedAcquisitionAttribution(), null);
console.log("PASS UTM capture, client analytics event and feature key, repeated-event guard, opt-out and GPC");
