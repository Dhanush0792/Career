const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const {spawn,execFileSync} = require("node:child_process");
const jwt = require("jsonwebtoken");
const assert = require("node:assert/strict");
const dir = fs.mkdtempSync(path.join(os.tmpdir(),"jxa-burst-"));
const secret = crypto.randomBytes(32).toString("hex");
const count = Number(process.argv[2] || 120);
assert(Number.isInteger(count) && count>=100 && count<=250);
const api = "http://127.0.0.1:8837/api";
const pg = process.argv.includes("--pg");
const pgDir = path.join(dir,"cluster");
let dbUrl = "";
if (pg) {
  const pass = crypto.randomBytes(24).toString("hex");
  const passwordFile = path.join(dir,"pg-password");
  fs.writeFileSync(passwordFile,pass,{mode:0o600});
  const opts = {stdio:"pipe",windowsHide:true,cwd:dir};
  try {
    execFileSync("initdb",["-D",pgDir,"-U","fixture","--auth=scram-sha-256","--pwfile="+passwordFile,"--locale=C","-E","UTF8"],opts);
  } finally { fs.unlinkSync(passwordFile); }
  execFileSync("pg_ctl",["-D",pgDir,"-l",path.join(dir,"db.log"),"-o","-h 127.0.0.1 -p 55483","-w","start"],{...opts,stdio:"ignore"});
  dbUrl = "postgresql://fixture:"+pass+"@127.0.0.1:55483/postgres";
}
const server = spawn(process.execPath,[path.join(__dirname,"sync-server.js")],{
  cwd:dir,stdio:["ignore","pipe","pipe"],env:{...process.env,PORT:"8837",NODE_ENV:"test",
  DATABASE_URL:dbUrl,DB_SSL_REJECT_UNAUTHORIZED:"false",JWT_SECRET:secret,SUPABASE_JWT_SECRET:secret,JOBXAPPLY_DATA_DIR:dir,
  RAZORPAY_KEY_ID:"",RAZORPAY_KEY_SECRET:"",RAZORPAY_WEBHOOK_SECRET:"",ADMIN_EMAILS:"owner@example.invalid",
  ENFORCE_LEGAL_ACCEPTANCE:"true",TRUST_PROXY:"false",REQUIRE_PG_FOR_PAYMENTS:"false"}
});
server.stderr.resume();
const users = Array.from({length:count},(_,i)=>jwt.sign({sub:"fixture-"+i,email:"candidate"+i+"@example.invalid",
  role:"authenticated",app_metadata:{provider:"google"},email_confirmed_at:new Date().toISOString()},secret,{expiresIn:"10m"}));
async function request(token,route,body){
  const r=await fetch(api+route,{method:body?"POST":"GET",signal:AbortSignal.timeout(30000),
    headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:body?JSON.stringify(body):undefined});
  const bytes=Buffer.from(await r.arrayBuffer());
  if(r.ok && body?.format==="pdf") assert.equal(bytes.subarray(0,5).toString(),"%PDF-");
  return r.status;
}
async function burst(name,route,body){
  const start=performance.now(), timings=[], statuses={};
  await Promise.all(users.map(async token=>{
    const status=await request(token,route,body);
    statuses[status]=(statuses[status]||0)+1;
    timings.push(Math.round(performance.now()-start));
  }));
  timings.sort((a,b)=>a-b);
  console.log(name,statuses,"p95 ms",timings[Math.ceil(count*.95)-1],"max ms",timings.at(-1));
  if(statuses[200]!==count)process.exitCode=1;
}
(async()=>{
  await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error("Fixture did not start")),10000);
    server.stdout.on("data",b=>{if(b.toString().includes("running on")){clearTimeout(timer);resolve()}});
    server.once("exit",()=>{clearTimeout(timer);reject(Error("Server exited"))});
  });
  if (pg) {
    let ready=false;
    for(let i=0;i<60 && !ready;i++){
      ready=(await (await fetch(api+"/status")).json()).paymentHealth.pgPersistence;
      if(!ready) await new Promise(resolve=>setTimeout(resolve,100));
    }
    assert(ready,"Disposable PostgreSQL failed to initialize");
    console.log("PostgreSQL active");
  }
  await burst("OAuth first profile","/profile");
  await burst("Consent","/legal/accept",{acceptTerms:true,acceptPrivacy:true,ageConfirmed18Plus:true,analyticsOptIn:false});
  const draft={fullName:"Test Candidate",email:"test@example.invalid",summary:"Software developer with experience building web applications.",skills:"Java, SQL, Python"};
  await burst("Preview","/resume/generate",{templateId:"F01",preview:true,draft});
  await burst("PDF","/resume/generate",{templateId:"F01",format:"pdf",draft});
  await burst("Private profile","/profile");
  assert.equal(await request(users[1],"/admin/system/health"),403);
  const abuse=await Promise.all(Array.from({length:21},()=>request(users[0],"/verify-payment",{})));
  assert.equal(abuse.filter(code=>code===429).length,1);
  assert.equal(await request(users[1],"/profile"),200);
  const flood=await Promise.all(Array.from({length:121},()=>request(users[2],"/plans")));
  assert(flood.includes(429));
  assert.equal(await request(users[3],"/plans"),200);
  assert.equal((await fetch(api+"/health")).status,200);
  console.log("PASS admin denial, verification throttle, account isolation and health");
})().catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>{
  const clean = () => {
    if(pg) execFileSync("pg_ctl",["-D",pgDir,"-m","fast","-w","stop"],{stdio:"pipe",windowsHide:true});
    fs.rmSync(dir,{recursive:true,force:true});
  };
  if(server.exitCode===null) server.once("close",clean);
  else clean();
  server.kill();
});
