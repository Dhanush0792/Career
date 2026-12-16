const assert=require("node:assert/strict"),fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {execFileSync}=require("node:child_process"),{chromium}=require("playwright");

async function run(){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"jxa-sidebar-"));
 const ext=path.join(dir,"extension");
 fs.mkdirSync(ext);
 execFileSync("tar.exe",["-xf",path.resolve("frontend/jobxapply-extension.zip"),"-C",ext]);
 const ctx=await chromium.launchPersistentContext(path.join(dir,"profile"),{channel:"msedge",headless:false,acceptDownloads:true,args:["--disable-extensions-except="+ext,"--load-extension="+ext]});
 try{
  const worker=ctx.serviceWorkers()[0]||await ctx.waitForEvent("serviceworker",{timeout:10000});
  const page=await ctx.newPage();
  await page.goto(new URL("sidepanel.html",worker.url()).href);
  const messages=await page.evaluate(async()=>{
   const keys=["jobxapplyProfile","jobxapplyProfiles","jobxapplyActiveProfileId"];
   const before=await chrome.storage.local.get(keys);
   const reply=await chrome.runtime.sendMessage({type:"jobxapply:loadMockProfile"}).catch(()=>null);
   return {before,after:await chrome.storage.local.get(keys),reply};
  });
  assert.notEqual(messages.reply?.ok,true);
  assert.deepEqual(messages.after,messages.before);
  console.log("PASS obsolete mock message did not mutate packaged extension storage");

  for(const view of ["trackerView","profileView","settingsView","dashboardView"]){
   await page.locator("#tab-"+view).click();
   assert.equal(await page.locator("#tab-"+view).getAttribute("aria-selected"),"true");
   await page.locator("#"+view).waitFor({state:"visible"});
  }
  const draft=page.locator("#spCoverLetterOutput");
  await draft.evaluate(input=>{for(let node=input.parentElement;node;node=node.parentElement){if(node.tagName==="DETAILS")node.open=true;}});
  await draft.fill("Fictional Candidate\n\nThis is a local application fixture.");
  await page.locator("#spPreviewCoverBtn").click();
  const dialog=page.locator("#spDocumentPreview");
  await dialog.waitFor({state:"visible"});
  assert.equal(await page.locator("#spPreviewLetter").inputValue(),"Fictional Candidate\n\nThis is a local application fixture.");
  await dialog.getByRole("button",{name:"Close",exact:true}).click();
  await dialog.waitFor({state:"hidden"});
  const downloaded=page.waitForEvent("download");
  await page.locator("#spDownloadCoverBtn").click();
  const pdf=await downloaded;
  assert.match(pdf.suggestedFilename(),/\.pdf$/);
  assert.equal(fs.readFileSync(await pdf.path()).subarray(0,8).toString(),"%PDF-1.4");
  console.log("PASS packaged sidebar tabs, editable cover-letter preview, close, and actual PDF download");

  const url="https://job-boards.greenhouse.io/example/jobs/100";
  await ctx.route(url,route=>route.fulfill({
   contentType:"text/html",
   body:'<!doctype html><form><label>First name <input name="first_name"></label><label>Resume <input id="resume" type="file" accept=".pdf"></label><button>Submit</button></form>'
  }));
  await ctx.route("https://boards-api.greenhouse.io/**",route=>route.fulfill({status:404,body:""}));
  const portal=await ctx.newPage();
  await portal.goto(url);
  const fileData=fs.readFileSync(await pdf.path()).toString("base64");
  const tabId=await worker.evaluate(async url=>(await chrome.tabs.query({})).find(tab=>tab.url===url).id,url);
  await page.evaluate(async ({url,tabId,fileData})=>{
   const original=chrome.tabs.query.bind(chrome.tabs);
   chrome.tabs.query=filter=>filter.active ? Promise.resolve([{id:tabId,url}]) : original(filter);
   await chrome.storage.local.set({
    jobxapplyEmail:"fixture@example.test",jobxapplyActiveProfileId:"default",
    jobxapplyProfile:{fullName:"Fictional Candidate",email:"fixture@example.test"},
    jobxapplyDefaultResumes:{owner:"fixture@example.test",byPersona:{default:{fileData,fileName:"Fixture_Resume.pdf"}}}
   });
  },{url,tabId,fileData});
  await page.locator("#spRefreshJobBtn").click();
  await page.waitForFunction(()=>!document.querySelector("#spPreviewPdfBtn").disabled);
  const resumePreview=page.locator("#spPreviewPdfBtn");
  await resumePreview.evaluate(button=>{for(let node=button.parentElement;node;node=node.parentElement)if(node.tagName==="DETAILS")node.open=true;});
  await resumePreview.click();
  await dialog.waitFor({state:"visible"});
  assert.equal(await page.locator("#spPreviewTitle").innerText(),"Default resume");
  assert.match(await page.locator("#spPreviewFrame").getAttribute("src"),/^blob:/);
  await page.locator("#spPreviewAttach").click();
  await portal.waitForFunction(()=>document.querySelector("#resume").files[0]?.name==="Fixture_Resume.pdf");
  const bytes=await portal.locator("#resume").evaluate(async input=>Array.from(new Uint8Array(await input.files[0].arrayBuffer())));
  assert.deepEqual(Buffer.from(bytes),Buffer.from(fileData,"base64"));
  console.log("PASS packaged sidebar default resume PDF preview and attachment to the controlled portal form");
 }finally{await ctx.close();}
}
run().catch(error=>{console.error(error);process.exitCode=1});
