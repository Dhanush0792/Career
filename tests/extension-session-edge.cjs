const assert=require("node:assert/strict"),fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {execFileSync}=require("node:child_process"),{chromium}=require("playwright");
async function run(){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"jxa-session-"));
 const ext=path.join(dir,"extension");fs.mkdirSync(ext);
 execFileSync("tar.exe",["-xf",path.resolve("frontend/jobxapply-extension.zip"),"-C",ext]);
 const ctx=await chromium.launchPersistentContext(path.join(dir,"profile"),{channel:"msedge",headless:false,args:["--disable-extensions-except="+ext,"--load-extension="+ext]});
 try{
  const sw=ctx.serviceWorkers()[0]||await ctx.waitForEvent("serviceworker",{timeout:10000});
  const page=await ctx.newPage();
  const payload=exp=>"fixture."+Buffer.from(JSON.stringify({exp})).toString("base64url")+".fixture";
  await page.route("**/api/extension/pairing/redeem",route=>route.fulfill({json:{token:payload(Math.floor(Date.now()/1000)+300),email:"fixture@example.test"}}));
  await page.goto(new URL("popup.html",sw.url()).href);
  const record={fullName:"Local Fixture"};
  await page.evaluate(({record,token})=>chrome.storage.local.set({jobxapplyProfile:record,jobxapplyEmail:"fixture@example.test",jobxapplyToken:token}),{record,token:payload(1)});
  await page.reload();
  await page.locator("#loginStatus").getByText(/session expired/i).waitFor();
  assert.deepEqual(await page.evaluate(async()=> (await chrome.storage.local.get("jobxapplyProfile")).jobxapplyProfile),record);
  await page.locator("#loginPasscodeInput").evaluate(e=>e.closest("details").open=true);
  await page.locator("#loginPasscodeInput").fill("A".repeat(24));
  await page.locator("#loginPasscodeBtn").click();
  await page.locator("#popupConnection").getByText("Connected",{exact:true}).waitFor();
  page.on("dialog",dialog=>dialog.accept());
  await page.locator("#disconnectBtn").evaluate(e=>e.closest("details").open=true);
  await page.locator("#disconnectBtn").click();
  await page.locator("#loginStatus").getByText("Extension disconnected.").waitFor();
  const after=await page.evaluate(()=>chrome.storage.local.get(["jobxapplyProfile","jobxapplyToken"]));
  assert.deepEqual(after,{jobxapplyProfile:record});

  const sameSession = exp => "fixture."+Buffer.from(JSON.stringify({exp,sub:"fixture-user",session_id:"fixture-session"})).toString("base64url")+".fixture";
  const old = sameSession(1);
  const renewed = sameSession(Math.floor(Date.now()/1000)+300);
  await ctx.route("https://jobxapply.netlify.app/dashboard.html",route=>route.fulfill({
   contentType:"text/html",
   body:`<script>function ensureFreshAuthToken(){return ${JSON.stringify(renewed)}}</script>`
  }));
  const site=await ctx.newPage();
  await site.goto("https://jobxapply.netlify.app/dashboard.html");
  await sw.evaluate(async old=>{
   await chrome.storage.local.set({jobxapplyToken:old,jobxapplyAccountId:"fixture-account"});
   const original=fetch;
   globalThis.fetch=(url,options)=>String(url).endsWith("/extension/session/verify")
    ? Promise.resolve(Response.json({accountId:"fixture-account",email:"fixture@example.test"}))
    : original(url,options);
  },old);
  await page.reload();
  await page.locator("#popupConnection").getByText("Connected",{exact:true}).waitFor();
  assert.equal(await page.evaluate(async()=> (await chrome.storage.local.get("jobxapplyToken")).jobxapplyToken),renewed);
  assert.deepEqual(await page.evaluate(async()=> (await chrome.storage.local.get("jobxapplyProfile")).jobxapplyProfile),record);
  console.log("PASS same Google session renews silently from a signed-in website tab with mocked Google and verifier responses");
  console.log("PASS exact ZIP in Edge: expired session prompts reconnect, mocked pairing succeeds, disconnect retains local profile");
 }finally{await ctx.close();}
}
run().catch(error=>{console.error(error);process.exitCode=1});
