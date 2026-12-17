const assert=require("node:assert/strict"),fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {execFileSync}=require("node:child_process"),{chromium}=require("playwright");
const {isDeepStrictEqual}=require("node:util");
const builds=new Map();
if (process.env.JXA_UPGRADE_BASE_ZIP) {
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"jxa-exact-upgrade-"));
 execFileSync("tar.exe",["-xf",path.resolve(process.env.JXA_UPGRADE_BASE_ZIP),"-C",dir]);
 builds.set(JSON.parse(fs.readFileSync(path.join(dir,"manifest.json"))).version,dir);
}
for(const name of fs.readdirSync(os.tmpdir()).filter(name=>name.startsWith("jxa-release-"))){
 const dir=path.join(os.tmpdir(),name);
 try{builds.set(JSON.parse(fs.readFileSync(path.join(dir,"manifest.json"))).version,dir)}catch{}
}
(async()=>{
 for(const version of (process.env.JXA_UPGRADE_BASES || "0.2.5,0.2.6").split(",")){
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),"jxa-upgrade-"));
  const dir=path.join(temp,"extension");
  assert.ok(builds.get(version));
  fs.cpSync(builds.get(version),dir,{recursive:true});
  const launch=()=>chromium.launchPersistentContext(path.join(temp,"profile"),{channel:"msedge",headless:false,args:["--disable-extensions-except="+dir,"--load-extension="+dir]});
  async function pageOf(ctx){
   const sw=ctx.serviceWorkers()[0]||await ctx.waitForEvent("serviceworker",{timeout:10000});
   const page=await ctx.newPage();await page.goto(new URL("popup.html",sw.url()).href);return page;
  }
  let ctx=await launch(), fixture;
  try{
   const oldPage=await pageOf(ctx);
   // The legacy worker imports data on install. Seed an already-settled profile,
   // rather than racing that first-install import during fixture creation.
   await oldPage.waitForTimeout(1500);
   fixture=await oldPage.evaluate(async base=>{
    if(chrome.runtime.getManifest().version!==base)throw new Error("Unexpected base build");
    const {encryptProfileData}=await import(chrome.runtime.getURL("shared.js"));
    const passcode="fixture-only";
    const sealed=await encryptProfileData({fullName:"Upgrade Fixture"},passcode);
    const values={jobxapplyPasscode:passcode,jobxapplyEmail:"fixture@example.test",jobxapplyProfile:sealed,jobxapplyProfiles:{default:sealed,second:sealed},jobxapplyDefaultResumes:{owner:"fixture@example.test",byPersona:{default:{fileName:"Fixture.pdf",fileData:"JVBERi0xLjQ="}}},jobxapplyApplications:[{id:"fixture"}],jobxapplyState:{version:23,pending:true}};
    Object.assign(values,{
     careerhubProfile:{fullName:"Legacy Fixture"},
     careerhubProfiles:{default:{fullName:"Legacy Fixture"}},
     careerhubPasscode:"different-old-passcode",
     careerhubState:{version:1},
     careerhubActiveProfileId:"outdated-persona",
     jobxapplyActiveProfileId:""
    });
    await chrome.storage.local.set(values);return values;
   },version);
   const beforeClose=await oldPage.evaluate(keys=>chrome.storage.local.get(keys),Object.keys(fixture));
   assert.deepEqual(Object.keys(fixture).filter(key=>!isDeepStrictEqual(beforeClose[key],fixture[key])),[],"Old version changed storage before browser shutdown");
  }finally{await ctx.close()}
  if (process.env.JXA_UPGRADE_SOURCE) fs.cpSync(path.resolve(process.env.JXA_UPGRADE_SOURCE),dir,{recursive:true});
  else execFileSync("tar.exe",["-xf",path.resolve("frontend/jobxapply-extension.zip"),"-C",dir]);
  ctx=await launch();
  try{
   const actual=await (await pageOf(ctx)).evaluate(async keys=>{
    const state=await chrome.storage.local.get(keys);
    const {decryptProfileData}=await import(chrome.runtime.getURL("shared.js"));
    return {state,profile:await decryptProfileData(state.jobxapplyProfile,state.jobxapplyPasscode),version:chrome.runtime.getManifest().version};
   },Object.keys(fixture));
   assert.equal(actual.version, process.env.JXA_UPGRADE_VERSION || "0.2.16");
   assert.deepEqual(Object.keys(actual.state).filter(key => !isDeepStrictEqual(actual.state[key], fixture[key])), [], "Upgrade changed storage fields");
   assert.equal(actual.profile.fullName,"Upgrade Fixture");
   assert.deepEqual(ctx.serviceWorkers().map(worker=>new URL(worker.url()).pathname),["/worker-entry.js"]);
   console.log("PASS Edge upgrade "+version+" -> "+actual.version+" with ciphertext, reopened vault, personas, document bytes, tracker and pending state");
  }finally{await ctx.close()}
 }
})().catch(e=>{console.error(e);process.exitCode=1});
