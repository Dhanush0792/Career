const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs"), path = require("node:path"), os = require("node:os");

(async () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(),"jxa-device-edge-"));
  const ext = path.resolve(process.env.JXA_EXTENSION_DIR || "extension");
  const download = path.join(temp,"extension");
  if (process.env.JXA_TEST_ZIP) {
    fs.mkdirSync(download);
    execFileSync("tar.exe", ["-xf", path.resolve(process.env.JXA_TEST_ZIP), "-C", download]);
  }
  const dir = process.env.JXA_TEST_ZIP ? download : ext;
  const profileDir = path.join(temp,"browser");
  let context, page, worker;
  const start = async () => {
    context = await chromium.launchPersistentContext(profileDir, {
      channel: "msedge", headless: false,
      args: ["--disable-extensions-except=" + dir, "--load-extension=" + dir]
    });
    worker = context.serviceWorkers()[0] || await context.waitForEvent("serviceworker", {timeout:10000});
    page = await context.newPage();
    await page.goto(new URL("popup.html",worker.url()).href);
    await page.locator("#popupConnection").getByText(/^(Disconnected|Connected|Local profile)$/).waitFor();
  };
  const bindBackend = () => worker.evaluate(() => {
    const original = fetch;
    const tokens = (key) => ({
      accountId: key === "B" ? "fixture-owner-b" : "fixture-owner-a",
      email: `fixture-${key.toLowerCase()}@example.test`,
      accessToken: "jxa_at_" + key.repeat(43),
      renewalToken: "jxa_rt_" + key.repeat(43),
      accessExpiresAt: Date.now() + 600000
    });
    globalThis.fetch = (input, options) => {
      const url = String(input);
      if (url.endsWith("/extension/pairing/redeem")) {
        const body = JSON.parse(options.body);
        if (!body.installationId) throw Error("No installation binding");
        return Promise.resolve(Response.json(tokens(body.code[0])));
      }
      if (url.endsWith("/extension/session/renew")) {
        const body = JSON.parse(options.body);
        if (!body.installationId || body.renewalToken !== "jxa_rt_" + "A".repeat(43)) throw Error("Wrong renewal request");
        return Promise.resolve(Response.json({...tokens("A"),accessToken:"jxa_at_"+"C".repeat(43),renewalToken:"jxa_rt_"+"C".repeat(43)}));
      }
      if (url.endsWith("/extension/session/revoke")) {
        globalThis.delayedProfile?.(Response.json({version:99,activeProfileId:"default",profiles:{default:{fullName:"Late cloud"}}}));
        globalThis.delayedEntitlement?.(Response.json({tier:"pro",subscription:{planId:"pro"}}));
        globalThis.delayedSave?.(Response.json({state:{version:100,activeProfileId:"default",profiles:{default:{fullName:"Late save"}}}}));
        return Promise.resolve(Response.json({ok:true}));
      }
      if (globalThis.holdDeviceResponses && url.endsWith("/api/profile") && options?.method === "POST") {
        return new Promise(resolve => { globalThis.delayedSave=resolve; });
      }
      if (globalThis.holdDeviceResponses && url.includes("/extension/session/read?resource=profile")) {
        return new Promise(resolve => { globalThis.delayedProfile=resolve; });
      }
      if (globalThis.holdDeviceResponses && url.includes("/extension/session/read?resource=subscription")) {
        return new Promise(resolve => { globalThis.delayedEntitlement=resolve; });
      }
      if (url.endsWith("/subscription") || url.endsWith("/maps")) return Promise.resolve(Response.json({}));
      return original(input,options);
    };
  });
  const pair = async key => {
    await bindBackend();
    await page.locator("#loginPasscodeInput").evaluate(input=>input.closest("details").open=true);
    await page.locator("#loginPasscodeInput").fill(key.repeat(24));
    await page.locator("#loginPasscodeBtn").click();
    // The worker schedules a real extension reload. Browser restart also covers
    // interruption between journaling the switch and applying it.
    await new Promise(resolve=>setTimeout(resolve,850));
    await context.close();
    await start();
    const account = await page.evaluate(async()=> (await chrome.storage.local.get("jobxapplyAccountId")).jobxapplyAccountId);
    assert.equal(account, "fixture-owner-" + key.toLowerCase());
  };
  const disconnect = async () => {
    await bindBackend();
    page.on("dialog",dialog=>dialog.accept());
    await page.locator("#disconnectBtn").evaluate(button=>button.closest("details").open=true);
    await page.locator("#disconnectBtn").click();
    await page.locator("#loginStatus").getByText("Extension disconnected.").waitFor();
  };
  const read = keys => page.evaluate(keys=>chrome.storage.local.get(keys),keys);
  try {
    await start();
    await pair("A");
    const aData = await page.evaluate(async()=>{
      const {encryptProfileData}=await import(chrome.runtime.getURL("shared.js"));
      const sealed=await encryptProfileData({fullName:"Account A fixture"},"fixture-passcode");
      const values={
        jobxapplyProfile:sealed,jobxapplyProfiles:{default:sealed},jobxapplyPasscode:"fixture-passcode",
        jobxapplyDefaultResumes:{owner:"fixture-a@example.test",byPersona:{default:{fileData:"JVBERi0xLjQ="}}},
        jobxapplyApplications:[{id:"a-tracker"}],jobxapplyState:{pending:true,version:17}
      };
      await chrome.storage.local.set(values);return values;
    });
    await bindBackend();
    await worker.evaluate(()=>{globalThis.holdDeviceResponses=true;});
    await page.evaluate(()=>{
      void chrome.runtime.sendMessage({type:"jobxapply:getProfile",force:true}).catch(()=>{});
      void chrome.runtime.sendMessage({type:"jobxapply:setProfile",profiles:{default:{fullName:"A outbound draft"}}}).catch(()=>{});
      void chrome.runtime.sendMessage({type:"jobxapply:getEntitlement",force:true}).catch(()=>{});
    });
    let both=false;
    for(let i=0;i<100 && !both;i++){
      both=await worker.evaluate(()=>Boolean(globalThis.delayedProfile && globalThis.delayedEntitlement && globalThis.delayedSave));
      if(!both) await new Promise(resolve=>setTimeout(resolve,50));
    }
    assert.ok(both,"Profile pull, save and entitlement requests did not enter flight");
    await disconnect();
    await pair("B");
    const bStart = await read(Object.keys(aData));
    assert.equal(bStart.jobxapplyProfile,null);
    assert.equal(bStart.jobxapplyPasscode,null);
    assert.equal(bStart.jobxapplyDefaultResumes,null);
    assert.deepEqual(bStart.jobxapplyApplications,[]);
    assert.notEqual((await read("jobxapplyEntitlement")).jobxapplyEntitlement?.tier,"pro");
    await page.evaluate(()=>chrome.storage.local.set({jobxapplyProfile:{fullName:"B offline edit"},jobxapplyState:{pending:true,version:5}}));
    await disconnect();
    await pair("A");
    assert.deepEqual(await read(Object.keys(aData)),aData);
    const inactive = "jobxapplyVault:fixture-owner-b";
    const bSaved = (await read(inactive))[inactive];
    assert.equal(bSaved.jobxapplyProfile.fullName,"B offline edit");
    assert.deepEqual(bSaved.jobxapplyState,{pending:true,version:5});
    assert.equal(context.pages().some(tab=>tab.url().includes("jobxapply.netlify.app")),false);
    await bindBackend();
    await page.evaluate(()=>chrome.storage.local.set({jobxapplyAccessExpiresAt:1}));
    await page.reload();
    await page.locator("#popupConnection").getByText("Connected",{exact:true}).waitFor();
    assert.equal((await read("jobxapplyToken")).jobxapplyToken,"jxa_at_"+"C".repeat(43));
    assert.equal(context.pages().some(tab=>tab.url().includes("jobxapply.netlify.app")),false);
    const reopened = await page.evaluate(async()=>{
      const {decryptProfileData}=await import(chrome.runtime.getURL("shared.js"));
      const {jobxapplyProfile,jobxapplyPasscode}=await chrome.storage.local.get(["jobxapplyProfile","jobxapplyPasscode"]);
      return (await decryptProfileData(jobxapplyProfile,jobxapplyPasscode)).fullName;
    });
    assert.equal(reopened,"Account A fixture");
    console.log("PASS Edge A to B to A across restarts, vault/document/tracker preservation, offline isolation, and device renewal without a website tab. Delayed profile pull, save and plan responses did not cross the switch (controlled API)");
  } finally {
    await context?.close();
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
