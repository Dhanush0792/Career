const assert = require("node:assert/strict");
const { randomUUID, randomBytes } = require("node:crypto");
const { spawn, execFileSync } = require("node:child_process");
const net = require("node:net");
const { chromium } = require("playwright");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { Pool } = require("../backend/node_modules/pg");

async function verifyBrowserHttp(session, installationId) {
  const listener = net.createServer();
  await new Promise(resolve => listener.listen(0, "127.0.0.1", resolve));
  const port = listener.address().port;
  await new Promise(resolve => listener.close(resolve));
  const base = `http://127.0.0.1:${port}/api`;
  const server = spawn(process.execPath, ["backend/sync-server.js"], {
    env: { ...process.env, PORT: String(port), JWT_SECRET: randomBytes(32).toString("hex"),
      EXTENSION_PAIRING_KEY: randomBytes(32).toString("hex"), ALLOWED_EXTENSION_IDS: "knilojmcoopohbcnkclbikgfcnbblhnl" },
    stdio: "ignore"
  });
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "jxa-native-device-"));
  const extension = path.join(temp, "extension");
  let context;
  try {
    let ready = false;
    for (let i=0; i<60 && !ready; i++) {
      ready = await fetch(base + "/health").then(r => r.ok, () => false);
      if (!ready) await new Promise(resolve => setTimeout(resolve,150));
    }
    assert.ok(ready, "Local API did not start");
    fs.mkdirSync(extension);
    execFileSync("tar.exe", ["-xf", path.resolve("frontend/jobxapply-extension.zip"), "-C", extension]);
    context = await chromium.launchPersistentContext(path.join(temp, "browser"), {
      channel: "msedge", headless: false,
      args: ["--disable-extensions-except=" + extension, "--load-extension=" + extension]
    });
    const worker = context.serviceWorkers()[0] || await context.waitForEvent("serviceworker", {timeout:10000});
    const statuses = await worker.evaluate(async ({base, session, installationId}) => {
      const profile = token => fetch(base + "/extension/session/read?resource=profile", {method:"POST",headers:{Authorization:`Bearer ${token}`}});
      const original = await profile(session.accessToken);
      const outsideScope = await fetch(base + "/extension/session/read?resource=profile/export", {method:"POST",headers:{Authorization:`Bearer ${session.accessToken}`}});
      const renewed = await fetch(base + "/extension/session/renew",{
        method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({renewalToken:session.renewalToken,installationId})
      });
      const data = await renewed.json();
      const next = await profile(data.accessToken);
      await chrome.storage.local.set({
        jobxapplyToken: data.accessToken, jobxapplyAccountId: data.accountId,
        jobxapplyActiveProfileId: "default", jobxapplyState: {version: 0}
      });
      const localFetch = fetch;
      globalThis.fetch = (url, options) => {
        const target = new URL(url);
        if (target.origin !== "https://jobxapply-backend.onrender.com" || !target.pathname.startsWith("/api/")) {
          throw Error("Unexpected fixture destination");
        }
        return localFetch(base + target.pathname.slice(4) + target.search, options);
      };
      return [original.status, outsideScope.status, renewed.status, next.status];
    },{base,session,installationId});
    assert.deepEqual(statuses,[200,403,200,200]);
    const page = await context.newPage();
    await page.goto(new URL("profile.html",worker.url()).href);
    const save = fullName => page.evaluate(name => chrome.runtime.sendMessage({
      type:"jobxapply:setProfile", profiles:{default:{fullName:name}}
    }),fullName);
    assert.equal((await save("First revision")).state?.version,1);
    assert.equal((await save("Second revision")).state?.version,2);
    await page.evaluate(() => chrome.storage.local.set({jobxapplyState:{version:1}}));
    const conflict = await save("Stale revision");
    assert.equal(conflict.conflict,true);
    const saved = await page.evaluate(() => chrome.storage.local.get("jobxapplyProfileConflict"));
    assert.equal(saved.jobxapplyProfileConflict.state.version,2);
    assert.equal(saved.jobxapplyProfileConflict.state.profiles.default.fullName,"Second revision");
    console.log("PASS frozen worker saved two PostgreSQL revisions, detected a stale write and read back the winning profile");
    console.log("PASS native Edge requests to real local API and PostgreSQL: authenticated read, scope denial, renewal and renewed read");
  } finally {
    await context?.close();
    server.kill();
  }
}

async function run() {
  const target = process.env.JXA_DEVICE_TEST_DATABASE;
  assert.match(target || "", /^postgresql:\/\/(?:postgres|fixture:[0-9a-f]{40})@127\.0\.0\.1:\d+\/postgres\?sslmode=disable$/);
  const pool = new Pool({ connectionString: target });
  process.env.JOBXAPPLY_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "jxa-device-data-"));
  process.env.DATABASE_URL = target;
  process.env.NODE_ENV = "test";
  try {
    await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash VARCHAR(255)");
    await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS created_at BIGINT");
    await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS last_sync BIGINT");
    await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS passcode_hash VARCHAR(255)");
    const db = require("../backend/db");
    for (let i = 0; i < 50 && !db.getPoolStats()?.totalCount; i++) {
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    const service = require("../backend/extension-device-sessions").createDeviceSessions(db);
    const user = { id: "device-fixture", email: "device@example.test" };
    await pool.query("INSERT INTO users (id,email,status) VALUES ($1,$2,'active')",[user.id,user.email]);
    const installationId = randomUUID();
    const origin = "chrome-extension://knilojmcoopohbcnkclbikgfcnbblhnl";
    const base = { user, installationId, origin, googleSessionId: randomUUID(), googleIssuedAt: Date.now() };
    let initial;
    for (let i = 0; i < 20 && !initial; i++) {
      try { initial = await service.issue(base); }
      catch (error) {
        if (!/persistence unavailable/.test(error.message)) throw error;
        await new Promise(resolve => setTimeout(resolve, 150));
      }
    }
    assert.ok(initial);
    assert.equal((await service.authenticate(initial.accessToken,origin)).id,user.id);
    assert.equal(await service.authenticate(initial.accessToken,"chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"),null);
    const rotate = token => service.renew({renewalToken:token,installationId,origin});
    assert.equal(await service.renew({renewalToken:initial.renewalToken,installationId:randomUUID(),origin}),null);
    const next = await rotate(initial.renewalToken);
    assert.ok(next);
    assert.equal(await service.authenticate(initial.accessToken,origin),null);
    assert.equal(await rotate(initial.renewalToken),null);
    assert.equal(await service.authenticate(next.accessToken,origin),null);
    initial = await service.issue(base);
    await pool.query("UPDATE extension_device_sessions SET access_expires_at=NOW()-INTERVAL '1 second'");
    assert.equal(await service.authenticate(initial.accessToken,origin),null);
    const expiredRenewed = await rotate(initial.renewalToken);
    assert.ok(expiredRenewed);
    await service.revoke({renewalToken:expiredRenewed.renewalToken,installationId,origin});
    assert.equal(await rotate(expiredRenewed.renewalToken),null);
    initial = await service.issue(base);
    await db.revokeExtensionDevicesForGoogleSession(user.id,base.googleSessionId);
    assert.equal(await service.authenticate(initial.accessToken,origin),null);
    assert.equal(await service.issue(base),null);
    initial = await service.issue({...base,googleSessionId:randomUUID()});
    await pool.query("UPDATE users SET status='suspended' WHERE id=$1",[user.id]);
    assert.equal(await rotate(initial.renewalToken),null);
    await pool.query("UPDATE users SET status='active' WHERE id=$1",[user.id]);
    const results = await Promise.all([rotate(initial.renewalToken),rotate(initial.renewalToken)]);
    assert.equal(results.filter(Boolean).length,1);
    assert.equal(await service.authenticate(results.find(Boolean).accessToken,origin),null);
    initial = await service.issue({...base,googleSessionId:randomUUID()});
    if (process.env.JXA_DEVICE_HTTP === "1") await verifyBrowserHttp(initial, installationId);
    await pool.query("DELETE FROM users WHERE id=$1",[user.id]);
    assert.equal(await rotate(initial.renewalToken),null);
    console.log("PASS PostgreSQL: expiry, rotation, replay, concurrent renewals, origin and installation binding, revocation, suspension and deletion");
  } finally {
    await pool.end();
  }
}
run().then(()=>process.exit(0), error=>{console.error(error.message);process.exit(1);});
