const assert = require("node:assert/strict");
const { mkdtempSync, mkdirSync, cpSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join, resolve } = require("node:path");
const { execFileSync } = require("node:child_process");
const { chromium } = require("playwright");

// Current pairing and renewal are tested by extension-device-edge.cjs.
// This fixture checks that obsolete sessions and responses stay rejected.
(async () => {
  const dir = mkdtempSync(join(tmpdir(), "jxa-session-"));
  const ext = join(dir, "extension");
  mkdirSync(ext);
  if (process.env.JXA_EXTENSION_DIR) cpSync(resolve(process.env.JXA_EXTENSION_DIR), ext, { recursive: true });
  else execFileSync("tar.exe", ["-xf", resolve("frontend/jobxapply-extension.zip"), "-C", ext]);
  const context = await chromium.launchPersistentContext(join(dir, "browser"), {
    channel: "msedge", headless: false,
    args: ["--disable-extensions-except=" + ext, "--load-extension=" + ext]
  });
  try {
    const worker = context.serviceWorkers()[0] || await context.waitForEvent("serviceworker");
    const expired = "fixture.eyJleHAiOjF9.fixture";
    const profile = { fullName: "Local Fixture" };
    await worker.evaluate(async ({ expired, profile }) => {
      await chrome.storage.local.set({
        jobxapplyProfile: profile, jobxapplyEmail: "fixture@example.test", jobxapplyToken: expired
      });
      const nativeFetch = fetch;
      globalThis.fetch = (url, options) => String(url).endsWith("/api/extension/pairing/redeem")
        ? Promise.resolve(Response.json({ token: expired, email: "fixture@example.test" }))
        : nativeFetch(url, options);
    }, { expired, profile });
    const page = await context.newPage();
    await page.goto(new URL("popup.html", worker.url()).href);
    await page.locator("#loginStatus").getByText(/session expired/i).waitFor();
    await page.locator("#loginPasscodeInput").evaluate(input => input.closest("details").open = true);
    await page.locator("#loginPasscodeInput").fill("A".repeat(24));
    await page.locator("#loginPasscodeBtn").click();
    await page.locator("#loginStatus").getByText(/pairing failed/i).waitFor();
    const storage = await worker.evaluate(() =>
      chrome.storage.local.get(["jobxapplyProfile", "jobxapplyPendingAccount"]));
    assert.deepEqual(storage, { jobxapplyProfile: profile });
    assert(!context.pages().some(tab => tab.url().includes("jobxapply.netlify.app")));
    console.log("PASS packaged Edge rejects expired legacy sessions and obsolete pairing replies without changing the profile");
  } finally { await context.close(); }
})().catch(error => { console.error(error.message); process.exitCode = 1; });
