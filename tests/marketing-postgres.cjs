const assert = require("node:assert/strict");
const { createHmac, randomBytes, randomUUID } = require("node:crypto");
const { execFileSync, spawn } = require("node:child_process");
const { mkdtempSync, readFileSync, writeFileSync, unlinkSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join, resolve } = require("node:path");
const { once } = require("node:events");
const { Pool } = require("../backend/node_modules/pg");
const jwt = require("../backend/node_modules/jsonwebtoken");
const delivery = require("../backend/marketing-delivery");

const dir = mkdtempSync(join(tmpdir(), "jxa-marketing-pg-"));
const cluster = join(dir, "cluster");
const pgPort = 56000 + Math.floor(Math.random() * 2000);
const apiPort = pgPort + 2000;
const secret = randomBytes(32).toString("hex");
const webhookKey = randomBytes(32);
const webhookSecret = "whsec_" + webhookKey.toString("base64");
const pass = randomBytes(20).toString("hex");
const url = "postgresql://fixture:" + pass + "@127.0.0.1:" + pgPort + "/postgres";
const issuer = "https://fixture.supabase.co/auth/v1";
let child, pool, started = false;

function command(bin, args) {
  return execFileSync(bin, args, { windowsHide: true, stdio: bin === "pg_ctl" ? "ignore" : "pipe", timeout: 45000 });
}
async function transaction(fn) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally { client.release(); }
}
async function stop() {
  if (child && child.exitCode === null && child.signalCode === null) {
    const ended = once(child, "exit");
    child.kill();
    await ended;
  }
  child = null;
}
const base = "http://127.0.0.1:" + apiPort;
const token = (id, email) => jwt.sign({
  sub: id, email, role: "authenticated", iss: issuer, aud: "authenticated",
  email_confirmed_at: new Date().toISOString(), app_metadata: { provider: "google" }
}, secret, { expiresIn: "15m" });
const admin = token("fixture-owner", "owner@example.test");
const member = token("fixture-member", "member@example.test");
async function request(path, auth, body) {
  return fetch(base + path, {
    method: body === undefined ? "GET" : "POST",
    headers: { ...(auth ? { Authorization: "Bearer " + auth } : {}), "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
}
async function startBackend() {
  child = spawn(process.execPath, [resolve("backend/sync-server.js")], {
    cwd: dir, stdio: "ignore", windowsHide: true,
    // The disposable loopback cluster is intentionally plain PostgreSQL. Production
    // startup requires verified TLS; exercise its configuration validator separately.
    env: { ...process.env, NODE_ENV: "test", PORT: String(apiPort), DATABASE_URL: url,
      DB_SSL_REJECT_UNAUTHORIZED: "false",
      JOBXAPPLY_DATA_DIR: dir, JWT_SECRET: secret, SUPABASE_JWT_SECRET: secret,
      SUPABASE_URL: "https://fixture.supabase.co", ADMIN_EMAILS: "owner@example.test",
      ALLOWED_EXTENSION_IDS: "knilojmcoopohbcnkclbikgfcnbblhnl",
      MARKETING_DRY_RUN_WORKER: "0", MARKETING_LIVE_ENABLED: "0", MARKETING_SCHEDULER_SECRET: secret,
      MARKETING_RESEND_API_KEY: "", MARKETING_GMAIL_CLIENT_ID: "",
      MARKETING_GMAIL_CLIENT_SECRET: "", MARKETING_GMAIL_REFRESH_TOKEN: "",
      MARKETING_RESEND_WEBHOOK_SECRET: webhookSecret,
      MARKETING_UNSUBSCRIBE_SECRET: secret, RESEND_API_KEY: "", RAZORPAY_KEY_ID: "rzp_test_fixture",
      RAZORPAY_KEY_SECRET: "fixture", RAZORPAY_WEBHOOK_SECRET: "fixture", ENABLE_PUBLIC_CHECKOUT: "false" }
  });
  for (let attempt = 0; attempt < 75; attempt++) {
    try {
      if ((await request("/api/admin/marketing", admin)).status === 200) return;
    } catch {}
    if (child.exitCode !== null) throw new Error("Fixture backend exited");
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  throw new Error("Fixture backend did not become ready");
}
async function action(body) {
  const result = await request("/api/admin/marketing", admin, body);
  assert.equal(result.status, 200, body.action);
  return result.json();
}

(async () => {
  const pw = join(dir, "fixture-password");
  writeFileSync(pw, pass, { mode: 0o600 });
  command("initdb", ["-D", cluster, "-U", "fixture", "--auth=scram-sha-256", "--pwfile=" + pw, "--locale=C", "-E", "UTF8"]);
  unlinkSync(pw);
  command("pg_ctl", ["-D", cluster, "-l", join(dir, "pg.log"), "-o", "-h 127.0.0.1 -p " + pgPort, "-w", "start"]);
  started = true;
  pool = new Pool({ connectionString: url });
  await pool.query("CREATE ROLE anon; CREATE ROLE authenticated");
  const marketingMigrations = ["03_marketing_dry_run.sql", "04_marketing_delivery.sql", "05_marketing_delivery_provider.sql"];
  for (const file of marketingMigrations) {
    const sql = readFileSync("backend/migrations/" + file, "utf8");
    await pool.query(sql);
    await pool.query(sql);
  }
  const acl = await pool.query(`SELECT relrowsecurity, has_table_privilege('anon',oid,'SELECT') AS anon,
    has_table_privilege('authenticated',oid,'INSERT') AS auth FROM pg_class
    WHERE relname IN ('marketing_workspace','marketing_contacts','marketing_templates','marketing_deliveries','marketing_reports')`);
  assert.equal(acl.rowCount, 5);
  assert(acl.rows.every(row => row.relrowsecurity && !row.anon && !row.auth));
  await startBackend();
  const providerStatus = await (await request("/api/admin/communications", admin)).json();
  assert.equal(providerStatus.providerStatus.configured, false);
  assert.equal(providerStatus.providerStatus.provider, "disabled");
  const marketingStatus = await (await request("/api/admin/marketing", admin)).json();
  assert.equal(marketingStatus.liveReady, false);
  assert.equal(marketingStatus.liveProvider, null);
  assert.equal(marketingStatus.state.paused, true);
  if (process.env.JXA_DATABASE_DISABLED_EMAIL_ONLY === "1") {
    assert.equal((await request("/api/status")).status, 200);
    assert.equal((await request("/api/profile", member)).status, 200);
    assert.equal((await request("/api/marketing/tick", secret, {})).status, 200);
    assert.equal((await pool.query("SELECT count(*)::int AS n FROM marketing_deliveries")).rows[0].n, 0);
    console.log("PASS actual backend, authenticated profile, admin communications and scheduler tick with both providers unconfigured and live off");
    return;
  }
  // The backend creates its existing schema before new installations receive additive migrations.
  const profile = await request("/api/profile", member);
  assert.equal(profile.status, 200);
  const existingUser = (await pool.query("SELECT id, email FROM users WHERE email='member@example.test'")).rows[0];
  assert.ok(existingUser);
  const extensions = ["02_extension_pairing_sessions.sql", "03_extension_device_sessions.sql"];
  for (let pass = 0; pass < 2; pass++) {
    for (const file of [...extensions, ...marketingMigrations]) {
      await pool.query(readFileSync("backend/migrations/" + file, "utf8"));
    }
  }
  const extensionAcl = await pool.query(`SELECT relrowsecurity, has_table_privilege('anon',oid,'SELECT') AS anon,
    has_table_privilege('authenticated',oid,'INSERT') AS auth FROM pg_class
    WHERE relname IN ('extension_pairing_sessions','extension_device_sessions',
       'extension_device_renewal_history','extension_revoked_google_sessions')`);
  assert.equal(extensionAcl.rowCount, 4);
  assert(extensionAcl.rows.every(row => row.relrowsecurity && !row.anon && !row.auth));
  assert.deepEqual((await pool.query("SELECT id,email FROM users WHERE id=$1", [existingUser.id])).rows[0], existingUser);
  if (process.env.JXA_COMBINED_DEVICE_HTTP === "1" || process.env.JXA_DEVICE_ONLY === "1") {
    execFileSync(process.execPath, ["tests/extension-device-postgres.cjs"], {
      stdio: "inherit", timeout: 45000, windowsHide: true,
      env: { ...process.env, JXA_DEVICE_TEST_DATABASE: url + "?sslmode=disable", JXA_DEVICE_HTTP: "1",
        MARKETING_LIVE_ENABLED: "0", MARKETING_DRY_RUN_WORKER: "0", RESEND_API_KEY: "" }
    });
  }
  if (process.env.JXA_DEVICE_ONLY === "1") return;
  assert.equal((await request("/api/admin/marketing", null)).status, 401);
  assert.equal((await request("/api/admin/marketing", member)).status, 403);
  assert.equal((await request("/api/marketing/consent", member, { consent: true, segment: "remote", version: delivery.CONSENT_VERSION })).status, 200);
  const { state } = await action({ action: "create", name: "Restart fixture", channel: "linkedin",
    segment: "remote", landing: "/ats-checker.html", text: "Fixture post" });
  const campaign = state.campaigns[0].id;
  const event = { eventName: "ats_checker_used", source: "web", metadata: { campaignId: campaign, featureKey: "ats-checker" } };
  assert.equal((await request("/api/analytics/event", null, event)).status, 200);
  const duplicate = await (await request("/api/analytics/event", null, event)).json();
  assert.equal(duplicate.deduplicated, true);
  const campaignView = await (await request("/api/admin/marketing", admin)).json();
  assert.deepEqual(campaignView.live.consentedCampaignEventsLast30Days, [
    { campaign_id: campaign, event_name: "ats_checker_used", total: 1 }
  ]);
  const forbiddenSchedule = await request("/api/admin/marketing", admin, { action: "approve-live", id: campaign });
  assert.equal(forbiddenSchedule.status, 400);
  assert.equal((await request("/api/marketing/tick", "wrong", {})).status, 403);
  await action({ action: "approve", id: campaign });
  await action({ action: "schedule", id: campaign, dueAt: new Date(0).toISOString() });
  await action({ action: "resume" });
  await stop();
  await startBackend();
  const beforeTick = await (await request("/api/admin/marketing", admin)).json();
  assert.equal(beforeTick.state.campaigns[0].status, "scheduled");
  const ticks = await Promise.all(Array.from({length: 3}, () => request("/api/marketing/tick", secret, {})));
  assert(ticks.every(res => res.status === 200));
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM marketing_reports")).rows[0].n, 2);
  assert.equal((await (await request("/api/admin/marketing", admin)).json()).state.campaigns[0].status, "manual_publish_ready");
  const contactId = (await pool.query("SELECT id FROM marketing_contacts")).rows[0].id;
  const addDue = async () => (await pool.query(`INSERT INTO marketing_deliveries
    (campaign_id,contact_id,subject,body,landing,due_at)
    VALUES ($1,$2,'Fixture','Synthetic only','https://jobxapply.netlify.app/',now()) RETURNING id`,
  [randomUUID(), contactId])).rows[0].id;
  const env = { MARKETING_UNSUBSCRIBE_SECRET: secret, MARKETING_PUBLIC_API_ORIGIN: "https://fixture.example.test",
    MARKETING_SENDER_DISCLOSURE: "Fixture only" };
  const sent = [];
  const mock = { async send(message) {
    sent.push(message.id);
    return { status: "accepted", providerId: "fixture-" + message.id };
  } };
  const id = await addDue();
  await Promise.all(Array.from({length: 5}, () => delivery.runOne(transaction, mock, env)));
  assert.deepEqual(sent, [id]);
  const ambiguous = await addDue();
  await delivery.runOne(transaction, { send() { throw new Error("timeout"); } }, env);
  const abandoned = await addDue();
  assert.equal((await transaction(delivery.claim)).id, abandoned);
  await pool.query("UPDATE marketing_deliveries SET claimed_at=now()-interval '6 minutes' WHERE id=$1", [abandoned]);
  await stop();
  await startBackend();
  const retry = await addDue();
  await delivery.runOne(transaction, { send() { return { status: "retry" }; } }, env);
  assert.equal(await delivery.runOne(transaction, mock, env), false);
  await pool.query("UPDATE marketing_deliveries SET due_at=now() WHERE id=$1", [retry]);
  await delivery.runOne(transaction, mock, env);
  assert.deepEqual(sent, [id, retry]);
  const stateFixture = { campaigns: [{ id: randomUUID(), segment: "remote", channel: "email",
    status: "draft", landing: "https://jobxapply.netlify.app/ats-checker.html" }] };
  const campaignId = stateFixture.campaigns[0].id;
  const adminAction = (input, provider = "resend") =>
    transaction(client => delivery.adminAction(client, stateFixture, input, provider));
  await adminAction({ action: "save-template", key: "intro", subject: "Intro", text: "Fixture intro" });
  await adminAction({ action: "save-template", key: "next", subject: "Next", text: "Fixture follow-up" });
  await assert.rejects(adminAction({ action: "approve-live", id: campaignId, key: "intro" }, false), RangeError);
  await assert.rejects(adminAction({ action: "approve-live", id: campaignId, key: "intro", followupKey: "next" }, "gmail"),
    /follow-ups are unavailable/);
  await adminAction({ action: "approve-live", id: campaignId, key: "intro", followupKey: "next" });
  await assert.rejects(adminAction({ action: "schedule-live", id: campaignId, dueAt: new Date(Date.now()+60000).toISOString() }, "gmail"),
    /approved provider changed/);
  await adminAction({ action: "schedule-live", id: campaignId, dueAt: new Date(Date.now()+60000).toISOString() });
  await pool.query("UPDATE marketing_deliveries SET due_at=now() WHERE campaign_id=$1", [campaignId]);
  await delivery.runOne(transaction, mock, env);
  assert.equal(await delivery.runOne(transaction, mock, env), false, "Follow-up awaits delivery confirmation");
  const parentId = sent.at(-1);
  async function webhook(type, id, valid = true) {
    const raw = JSON.stringify({ type, data: { email_id: "fixture-" + id } });
    const timestamp = String(Math.floor(Date.now()/1000));
    const signature = createHmac("sha256", webhookKey).update("msg_fixture." + timestamp + "." + raw).digest("base64");
    return fetch(base + "/api/marketing/resend-webhook", { method: "POST", body: raw, headers: {
      "Content-Type": "application/json", "svix-id": "msg_fixture", "svix-timestamp": timestamp,
      "svix-signature": "v1," + (valid ? signature : "invalid")
    } });
  }
  assert.equal((await webhook("email.delivered", parentId, false)).status, 403);
  assert.equal((await webhook("email.delivered", parentId)).status, 200);
  assert.equal((await webhook("email.delivered", parentId)).status, 200);
  assert.equal(await delivery.runOne(transaction, mock, env), true);
  const followupId = sent.at(-1);
  assert.notEqual(followupId, parentId);
  const suppressed = await addDue();
  const link = "/api/marketing/unsubscribe?token=" + delivery.tokenFor(contactId, secret);
  assert.equal((await request(link)).status, 200);
  assert.equal((await pool.query("SELECT status FROM marketing_deliveries WHERE id=$1", [suppressed])).rows[0].status, "queued");
  assert.equal((await request(link, null, {})).status, 200);
  assert.equal((await pool.query("SELECT status FROM marketing_deliveries WHERE id=$1", [suppressed])).rows[0].status, "suppressed");
  assert.equal((await webhook("email.bounced", followupId)).status, 200);
  assert.equal((await webhook("email.delivered", followupId)).status, 200);
  assert.equal((await pool.query("SELECT status FROM marketing_deliveries WHERE id=$1", [followupId])).rows[0].status, "bounced");
  assert.equal(await delivery.runOne(transaction, mock, env), false);
  assert.equal(await delivery.runOne(transaction, mock, env), false);
  await transaction(client => delivery.consent(client, {
    email: "quota@example.test", segment: "senior", version: delivery.CONSENT_VERSION
  }));
  await pool.query("UPDATE marketing_deliveries SET claimed_at=now()-interval '25 hours' WHERE claimed_at IS NOT NULL");
  await pool.query(`INSERT INTO marketing_deliveries (campaign_id,contact_id,subject,body,landing,due_at)
    SELECT gen_random_uuid(), c.id,'Quota fixture','Synthetic only','https://jobxapply.netlify.app/',now()
    FROM marketing_contacts c CROSS JOIN generate_series(1,21) WHERE c.email='quota@example.test'`);
  const quotaClaims = await Promise.all(Array.from({ length: 21 }, () => transaction(delivery.claim)));
  assert.equal(quotaClaims.filter(Boolean).length, 20);
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM marketing_deliveries WHERE status='queued'")).rows[0].n, 1);
  console.log("PASS rolling delivery cap: 20 of 21 due rows claimed across concurrent workers");
  const gmailCampaign = { id: randomUUID(), segment: "senior", channel: "email", status: "draft",
    landing: "https://jobxapply.netlify.app/ats-checker.html" };
  stateFixture.campaigns.push(gmailCampaign);
  await adminAction({ action: "approve-live", id: gmailCampaign.id, key: "intro" }, "gmail");
  await adminAction({ action: "schedule-live", id: gmailCampaign.id, dueAt: new Date(Date.now()+60000).toISOString() }, "gmail");
  await pool.query("UPDATE marketing_deliveries SET due_at=now() WHERE campaign_id=$1", [gmailCampaign.id]);
  const gmailIds = [];
  const gmail = { name: "gmail", send(message) {
    gmailIds.push(message.id);
    return { status: "accepted", providerId: "gmail:fixture" };
  } };
  assert.equal(await delivery.runOne(transaction, gmail, env), true);
  assert.equal(await delivery.runOne(transaction, gmail, env), false);
  assert.equal(gmailIds.length, 1);
  await assert.rejects(adminAction({ action: "outcome", id: gmailIds[0], outcome: "delivered" }), /cannot verify delivery/);
  assert.equal((await pool.query("SELECT status FROM marketing_deliveries WHERE id=$1", [gmailIds[0]])).rows[0].status, "accepted");
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM marketing_deliveries WHERE provider='resend' AND status='queued'")).rows[0].n, 1);
  console.log("PASS Gmail campaigns are provider-pinned, acceptance stays unconfirmed, and the Resend queue remains isolated");
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM marketing_deliveries WHERE status='unknown' AND id=ANY($1)", [[ambiguous, abandoned]])).rows[0].n, 2);
  const contact = (await pool.query("SELECT id FROM marketing_contacts WHERE email='member@example.test'")).rows[0];
  if (contact) {
    const queuedDeletion = (await pool.query(`INSERT INTO marketing_deliveries
      (campaign_id,contact_id,subject,body,landing,due_at)
      VALUES (gen_random_uuid(),$1,'Deletion fixture','Synthetic only','https://jobxapply.netlify.app/',now())
      RETURNING id`, [contact.id])).rows[0].id;
    const deleted = await fetch(base + "/api/admin/users/fixture-member", {
      method: "DELETE", headers: { Authorization: "Bearer " + admin }
    });
    assert.equal(deleted.status, 200);
    const retained = (await pool.query("SELECT email, suppressed_at FROM marketing_contacts WHERE id=$1", [contact.id])).rows[0];
    assert.equal(retained.email, null);
    assert.ok(retained.suppressed_at);
    assert.equal((await pool.query("SELECT status FROM marketing_deliveries WHERE id=$1",[queuedDeletion])).rows[0].status,"suppressed");
    console.log("PASS fixture account deletion anonymized contact and suppressed queued delivery");
  } else {
    throw new Error("Deletion fixture could not locate the consented contact");
  }
  console.log("PASS PostgreSQL migrations/RLS, HTTP authorization, backend restart, concurrent claims, ambiguous recovery, paced retry, templates, signed webhooks, follow-up, unsubscribe, reports and manual queue");
})().catch(error => {
  console.error(error.name + ": " + error.message);
  process.exitCode = 1;
}).finally(async () => {
  await stop();
  if (pool) await pool.end();
  if (started) command("pg_ctl", ["-D", cluster, "-m", "fast", "-w", "stop"]);
});

