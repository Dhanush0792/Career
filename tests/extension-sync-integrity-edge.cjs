const assert = require("node:assert/strict");
const { mkdtempSync, mkdirSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join, resolve } = require("node:path");
const { execFileSync } = require("node:child_process");
const { chromium } = require("playwright");

async function run() {
  const temp = mkdtempSync(join(tmpdir(), "jxa-sync-race-"));
  let ext = resolve("extension");
  if (process.env.JXA_TEST_ZIP) {
    ext = join(temp, "extension");
    mkdirSync(ext);
    execFileSync("tar.exe", ["-xf", resolve(process.env.JXA_TEST_ZIP), "-C", ext]);
  }
  const launch = () => chromium.launchPersistentContext(join(temp, "browser"), {
    channel: "msedge", headless: false,
    args: ["--disable-extensions-except=" + ext, "--load-extension=" + ext]
  });
  let context = await launch();
  try {
    const worker = context.serviceWorkers()[0] || await context.waitForEvent("serviceworker");
    await worker.evaluate(async () => {
      await chrome.storage.local.set({
        jobxapplyToken: "fixture-token", jobxapplyAccountId: "fixture-account", jobxapplyEmail: "fixture@example.test",
        jobxapplyProfile: { fullName: "Initial local" }, jobxapplyProfiles: { default: { fullName: "Initial local" } },
        jobxapplyActiveProfileId: "default", jobxapplyState: { version: 1 }
      });
      const nativeFetch = fetch;
      globalThis.profileRequests = [];
      globalThis.fetch = (url, options) => {
        if (!String(url).endsWith("/api/profile") || options?.method === "POST") return nativeFetch(url, options);
        return new Promise(resolve => profileRequests.push(resolve));
      };
    });
    const page = await context.newPage();
    await page.goto(new URL("profile.html", worker.url()).href);
    const name = page.locator("#fullName");
    await page.waitForFunction(() => document.querySelector("#fullName").value === "Initial local");
    const waitForReads = async count => {
      for (let attempt = 0; attempt < 100; attempt++) {
        if (await worker.evaluate(() => profileRequests.length) >= count) return;
        await new Promise(resolve => setTimeout(resolve, 50));
      }
      throw new Error("Expected profile request was not issued.");
    };
    const start = async count => {
      await page.locator("#pullCloud").click();
      await waitForReads(count);
    };
    const respond = (index, value, version) => worker.evaluate(({ index, value, version }) => {
      profileRequests[index](Response.json({
        version, activeProfileId: "default", profiles: { default: { fullName: value } }
      }));
    }, { index, value, version });
    const localName = () => page.evaluate(async () => (await chrome.storage.local.get("jobxapplyProfile")).jobxapplyProfile.fullName);
    await start(1);
    await name.fill("Newer local save");
    await page.locator("#save").click();
    await page.waitForFunction(async () => (await chrome.storage.local.get("jobxapplyProfile")).jobxapplyProfile.fullName === "Newer local save");
    await respond(0, "Older cloud", 2);
    await page.waitForFunction(() => !/fetching from cloud/i.test(document.querySelector("#status").textContent));
    assert.equal(await name.inputValue(), "Newer local save", "A delayed pull overwrote the editor");
    assert.equal(await localName(), "Newer local save", "A delayed pull overwrote storage");
    console.log("PASS delayed pull preserved a newer saved draft");
    await page.locator("#conflictUseServer").click();
    await page.waitForFunction(() => document.querySelector("#fullName").value === "Older cloud");
    assert.equal(await localName(), "Older cloud");
    const recovery = await page.evaluate(async () => (await chrome.storage.local.get("jobxapplyProfileRecovery")).jobxapplyProfileRecovery);
    assert.equal(recovery.profile.fullName, "Newer local save");

    await start(2);
    await name.fill("Unsaved editor change");
    await respond(1, "Revised cloud", 3);
    await page.locator("#conflictUI").waitFor({ state:"visible" });
    assert.equal(await name.inputValue(), "Unsaved editor change");
    assert.equal(await localName(), "Older cloud");
    await page.locator("#conflictUseServer").click();
    await page.waitForFunction(() => document.querySelector("#fullName").value === "Revised cloud");
    assert.equal(await localName(), "Revised cloud");
    console.log("PASS delayed pull kept unsaved edits and explicit cloud choice archived the outgoing draft");

    await start(3);
    await start(4);
    await respond(3, "Winning cloud revision", 5);
    await page.waitForFunction(() => document.querySelector("#fullName").value === "Winning cloud revision");
    await respond(2, "Late cloud revision", 4);
    assert.equal(await name.inputValue(), "Winning cloud revision");
    assert.equal(await localName(), "Winning cloud revision");
    console.log("PASS reverse-order cloud reads applied only the latest response");

    await page.evaluate(async () => {
      const { jobxapplyProfiles } = await chrome.storage.local.get("jobxapplyProfiles");
      await chrome.storage.local.set({ jobxapplyProfiles:{...jobxapplyProfiles,other:{fullName:"Alternate persona"}} });
    });
    const sidebar = await context.newPage();
    await sidebar.goto(new URL("sidepanel.html",worker.url()).href);
    await sidebar.locator("#tab-profileView").click();
    await start(5);
    await sidebar.locator("#spPersonaSelect").evaluate(select => {
      select.value = "other";
      select.dispatchEvent(new Event("change",{bubbles:true}));
    });
    await page.waitForFunction(async () => (await chrome.storage.local.get("jobxapplyActiveProfileId")).jobxapplyActiveProfileId === "other");
    await respond(4, "Cloud for previous persona", 6);
    await page.locator("#status").getByText(/active profile changed/i).waitFor();
    assert.equal(await name.inputValue(), "Winning cloud revision");
    assert.equal(await localName(), "Alternate persona");
    console.log("PASS persona switch refused a delayed response for the previous persona");

    await page.reload();
    await page.waitForFunction(() => document.querySelector("#fullName").value === "Alternate persona");
    await name.fill("Offline draft survives restart");
    await page.locator("#save").click();
    await page.waitForFunction(async () => (await chrome.storage.local.get("jobxapplyProfile")).jobxapplyProfile.fullName === "Offline draft survives restart");
    await start(6);
    await worker.evaluate(() => profileRequests[5](Response.json({}, { status:503 })));
    await page.locator("#status").getByText(/unavailable/i).waitFor();
    assert.equal(await localName(),"Offline draft survives restart");
    await context.close();
    context = await launch();
    const restartedWorker = context.serviceWorkers()[0] || await context.waitForEvent("serviceworker");
    await restartedWorker.evaluate(() => {
      const nativeFetch=fetch;
      globalThis.fetch=(url,options)=>String(url).endsWith("/api/profile") ?
        Promise.resolve(Response.json({version:7,activeProfileId:"other",profiles:{
          default:{fullName:"Winning cloud revision"}, other:{fullName:"Different cloud edit"}
        }})) : nativeFetch(url,options);
    });
    const reopened = await context.newPage();
    await reopened.goto(new URL("profile.html",restartedWorker.url()).href);
    await reopened.waitForFunction(() => document.querySelector("#fullName").value === "Offline draft survives restart");
    await reopened.locator("#pullCloud").click();
    await reopened.locator("#conflictUI").waitFor({state:"visible"});
    assert.equal(await reopened.locator("#fullName").inputValue(),"Offline draft survives restart");
    const local = await reopened.evaluate(() => chrome.storage.local.get(["jobxapplyProfile","jobxapplyProfileConflict"]));
    assert.equal(local.jobxapplyProfile.fullName,"Offline draft survives restart");
    assert.equal(local.jobxapplyProfileConflict.state.profiles.other.fullName,"Different cloud edit");
    console.log("PASS offline save, restart, and reconnect retained both local and cloud versions");


  } finally {
    await context.close();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
