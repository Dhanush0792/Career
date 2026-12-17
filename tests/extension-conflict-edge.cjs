const assert=require("node:assert/strict"),fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {chromium}=require("playwright");
const {execFileSync}=require("node:child_process");
(async()=>{
 let ext=path.resolve("extension");
 if(process.env.JXA_TEST_ZIP){
  ext=fs.mkdtempSync(path.join(os.tmpdir(),"jxa-conflict-ext-"));
  execFileSync("tar.exe",["-xf",path.resolve(process.env.JXA_TEST_ZIP),"-C",ext]);
 }
 const user=fs.mkdtempSync(path.join(os.tmpdir(),"jxa-conflict-"));
 const ctx=await chromium.launchPersistentContext(user,{channel:"msedge",headless:false,args:["--disable-extensions-except="+ext,"--load-extension="+ext]});
 try{
  const worker=ctx.serviceWorkers()[0]||await ctx.waitForEvent("serviceworker",{timeout:10000});
  await worker.evaluate(async()=>{
   await chrome.storage.local.set({jobxapplyToken:"controlled-fixture",jobxapplyAccountId:"fixture-account",jobxapplyEmail:"fixture@example.test",jobxapplyActiveProfileId:"default",jobxapplyState:{version:1},jobxapplyProfiles:{default:{fullName:"Original local"}}});
   let version=2;
   const original=fetch;
   globalThis.fetch=async(url,options)=>{
    if(!String(url).endsWith("/api/profile"))return original(url,options);
    if(options?.method==="POST"){
     const payload=JSON.parse(options.body);
     if(payload.expectedVersion!==version)return Response.json({error:"Unexpected revision"},{status:409});
     if(version===2){version=3;return Response.json({error:"Cloud changed again"},{status:409});}
     return Response.json({state:{...payload,version:4}});
    }
    return Response.json({version,activeProfileId:"default",profiles:{default:{fullName:"Cloud fixture",city:"Cloud city"}}});
   };
  });
  const page=await ctx.newPage();
  await page.goto(new URL("profile.html",worker.url()).href);
  await page.locator("#fullName").fill("Retained local draft");
  await page.locator("#pushCloud").click();
  await page.locator("#conflictUI").waitFor({state:"visible"});
  assert.equal(await page.locator("#fullName").inputValue(),"Retained local draft");
  const read=()=>page.evaluate(()=>chrome.storage.local.get(["jobxapplyProfiles","jobxapplyState"]));
  assert.equal((await read()).jobxapplyProfiles.default.fullName,"Retained local draft");
  await page.locator("#conflictKeepLocal").click();
  await page.waitForFunction(async () => (await chrome.storage.local.get("jobxapplyProfileConflict")).jobxapplyProfileConflict?.state?.version===3);
  assert.equal(await page.locator("#fullName").inputValue(),"Retained local draft");
  await page.locator("#conflictKeepLocal").click();
  await page.locator("#conflictUI").waitFor({state:"hidden"});
  const result=await read();
  assert.equal(result.jobxapplyProfiles.default.fullName,"Retained local draft");
  assert.equal(result.jobxapplyState.version,4);
  console.log("PASS Edge conflict controls preserved local edits and retried the reviewed cloud revision");
 }finally{await ctx.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
