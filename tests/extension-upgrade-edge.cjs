const assert=require("node:assert/strict"),fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {execFileSync}=require("node:child_process"),{chromium}=require("playwright");
const {isDeepStrictEqual}=require("node:util");
const builds=new Map();
for(const name of fs.readdirSync(os.tmpdir()).filter(name=>name.startsWith("jxa-release-"))){
 const dir=path.join(os.tmpdir(),name);
 try{builds.set(JSON.parse(fs.readFileSync(path.join(dir,"manifest.json"))).version,dir)}catch{}
}
(async()=>{
 for(const version of ["0.2.5","0.2.6"]){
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
   fixture=await (await pageOf(ctx)).evaluate(async base=>{
    if(chrome.runtime.getManifest().version!==base)throw new Error("Unexpected base build");
    const {encryptProfileData}=await import(chrome.runtime.getURL("shared.js"));
    const passcode="fixture-only";
    const sealed=await encryptProfileData({fullName:"Upgrade Fixture"},passcode);
    const values={jobxapplyPasscode:passcode,jobxapplyEmail:"fixture@example.test",jobxapplyProfile:sealed,jobxapplyProfiles:{default:sealed,second:sealed},jobxapplyDefaultResumes:{owner:"fixture@example.test",byPersona:{default:{fileName:"Fixture.pdf",fileData:"JVBERi0xLjQ="}}},jobxapplyApplications:[{id:"fixture"}],jobxapplyState:{version:23,pending:true}};
    await chrome.storage.local.set(values);return values;
   },version);
  }finally{await ctx.close()}
  execFileSync("tar.exe",["-xf",path.resolve("frontend/jobxapply-extension.zip"),"-C",dir]);
  ctx=await launch();
  try{
   const actual=await (await pageOf(ctx)).evaluate(async keys=>{
    const state=await chrome.storage.local.get(keys);
    const {decryptProfileData}=await import(chrome.runtime.getURL("shared.js"));
    return {state,profile:await decryptProfileData(state.jobxapplyProfile,state.jobxapplyPasscode),version:chrome.runtime.getManifest().version};
   },Object.keys(fixture));
   assert.deepEqual(Object.keys(actual.state).filter(key => !isDeepStrictEqual(actual.state[key], fixture[key])), [], "Upgrade changed storage fields");
   assert.equal(actual.version,"0.2.12");
   assert.equal(actual.profile.fullName,"Upgrade Fixture");
   console.log("PASS Edge upgrade "+version+" -> 0.2.12 with ciphertext, reopened vault, personas, document bytes, tracker and pending state");
  }finally{await ctx.close()}
 }
})().catch(e=>{console.error(e);process.exitCode=1});
