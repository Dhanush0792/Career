const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const source=fs.readFileSync("extension/background.js","utf8");
const start=source.indexOf("async function pushProfileToServer(");
const end=source.indexOf("function getBaseDomain(",start);

test("profile conflict records the cloud version without overwriting the local draft",async()=>{
 const local={jobxapplyAccountId:"account",jobxapplyEmail:"fixture@example.test",jobxapplyProfiles:{default:{fullName:"Local draft"}},jobxapplyActiveProfileId:"default",jobxapplyState:{version:1}};
 const current={version:2,activeProfileId:"default",profiles:{default:{fullName:"Cloud draft"}}};
 let recorded;
 const chrome={storage:{local:{async get(){return structuredClone(local);},async set(){throw Error("Overwrote local state");}}}};
 const handler=vm.runInNewContext(source.slice(start,end)+"\npushProfileToServer",{
  chrome,PROFILE_KEYS:[],SYNC_API:"https://fixture.invalid",accountTransition:false,
  profileStorageLock:fn=>fn(),sameWorkspace:()=>true,sameProfile:()=>true,
  authenticatedFetch:async()=>Response.json({current},{status:409}),
  storeProfileConflict:async (draft,state)=>{recorded={draft,state};return {conflict:true,current:state};}
 });
 const response=await handler({profiles:local.jobxapplyProfiles});
 assert.equal(response.conflict,true);
 assert.equal(response.current.version,2);
 assert.equal(recorded.draft.jobxapplyProfiles.default.fullName,"Local draft");
 assert.equal(recorded.state.profiles.default.fullName,"Cloud draft");
});
