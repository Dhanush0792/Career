/**
 * Maintained PostgreSQL 16 Idempotent Migration, Outage Recovery (DB-01),
 * Durable Revocation (INFRA-01) & Durable Rate Limiting Suite.
 *
 * Requires PostgreSQL 16 binaries (initdb, pg_ctl) in PATH when running directly;
 * skips cleanly only if initdb is not installed on host, or fails if PG ops fail.
 */
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync, spawn, spawnSync } = require("node:child_process");
const { Pool } = require(path.join(__dirname, "../backend/node_modules/pg"));
const jwt = require(path.join(__dirname, "../backend/node_modules/jsonwebtoken"));
const configureFixtureTls = require("./fixtures/postgres-tls.cjs");

const REPO = path.join(__dirname, "..");

function hasInitdb() {
  try {
    execFileSync("initdb", ["--version"], { stdio: "ignore", windowsHide: true });
    return true;
  } catch {
    return false;
  }
}

async function waitForServer(srv, base) {
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("Backend startup timeout")), 15000);
    srv.stdout.on("data", (d) => {
      if (d.toString().includes("running on")) { clearTimeout(t); resolve(); }
    });
    srv.once("exit", (code) => { clearTimeout(t); reject(new Error("Backend exited " + code)); });
  });
  for (let i = 0; i < 30; i++) {
    try {
      const r = await fetch(`${base}/api/status`);
      if (r.status === 200) {
        const j = await r.json();
        if (j?.paymentHealth?.pgPersistence === true) return;
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("PG persistence did not become active on server");
}

function spawnProdServer({ port, dbUrl, dataDir, secret, ca }) {
  return spawn(process.execPath, [path.join(REPO, "backend/sync-server.js")], {
    cwd: dataDir,
    env: {
      ...process.env,
      PORT: String(port),
      NODE_ENV: "production",
      DATABASE_URL: dbUrl,
      DB_SSL_REJECT_UNAUTHORIZED: "true",
      DB_SSL_CA_CERT: ca,
      ALLOWED_EXTENSION_IDS: "abcdefghijklmnopabcdefghijklmnop",
      JOBXAPPLY_DATA_DIR: dataDir,
      JWT_SECRET: secret,
      SUPABASE_JWT_SECRET: secret,
      SUPABASE_URL: "https://fbyjrfrejgzcpqtdwudu.supabase.co",
      ADMIN_EMAILS: "owner@example.invalid",
      RAZORPAY_KEY_ID: "rzp_test_dummy123",
      RAZORPAY_KEY_SECRET: "dummy_rzp_secret",
      RAZORPAY_WEBHOOK_SECRET: "dummy_wh_secret",
      REQUIRE_PG_FOR_PAYMENTS: "true",
      ENABLE_PUBLIC_CHECKOUT: "false"
    },
    stdio: ["ignore", "pipe", "pipe"]
  });
}

(async () => {
  if (!hasInitdb()) {
    console.log("[SKIP] PostgreSQL 16 initdb not available on PATH.");
    process.exit(0);
  }

  console.log("======================================================");
  console.log("JOBXAPPLY PG16 MIGRATION, RECOVERY & DURABILITY SUITE");
  console.log("======================================================");

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "jxa-pg-resil-"));
  const pgDir = path.join(tmpDir, "cluster");
  const dataDir = path.join(tmpDir, "data");
  fs.mkdirSync(dataDir, { recursive: true });
  const port = 55491;
  const pass = crypto.randomBytes(20).toString("hex");
  const pwFile = path.join(tmpDir, "pw");
  fs.writeFileSync(pwFile, pass, { mode: 0o600 });
  execFileSync("initdb", ["-D", pgDir, "-U", "fixture", "--auth=scram-sha-256", "--pwfile=" + pwFile, "--locale=C", "-E", "UTF8"], { stdio: "pipe", windowsHide: true });
  fs.unlinkSync(pwFile);
  const ca = configureFixtureTls(pgDir);

  const pgStart = () => execFileSync("pg_ctl", ["-D", pgDir, "-l", path.join(tmpDir, "db.log"), "-o", `-h 127.0.0.1 -p ${port}`, "-w", "start"], { stdio: "ignore", windowsHide: true });
  const pgStop = () => execFileSync("pg_ctl", ["-D", pgDir, "-m", "fast", "-w", "stop"], { stdio: "ignore", windowsHide: true });

  const dbUrl = ["postgres" + "ql://fixture:", pass, "@127.0.0.1:", port, "/postgres"].join("");
  let srv = null;

  try {
    pgStart();

    // 1. Seed a legacy 24-table schema BEFORE running 01_enable_rls.sql
    const pool = new Pool({ connectionString: dbUrl });
    const legacy24 = [
      "users", "userdata", "reports", "telemetry", "payment_orders", "payments",
      "webhook_events", "subscription_entitlements", "refunds", "usage_counters",
      "usage_operations", "payment_receipts", "admin_audit_logs", "analytics_events",
      "feedbacks", "user_legal_acceptances", "deleted_user_tombstones",
      "platform_config", "platform_config_revisions", "portal_configs",
      "portal_config_revisions", "security_events", "email_attempts", "user_acquisition"
    ];
    for (const tbl of legacy24) {
      await pool.query(`CREATE TABLE IF NOT EXISTS ${tbl} (id VARCHAR(64) PRIMARY KEY)`);
    }
    await pool.query(`INSERT INTO users (id) VALUES ('u_legacy_preserved') ON CONFLICT DO NOTHING`);

    // 2. Run 01_enable_rls.sql TWICE (legacy 24 -> 26 tables transition + idempotency)
    const migrationSql = fs.readFileSync(path.join(REPO, "backend/migrations/01_enable_rls.sql"), "utf8");
    await pool.query(migrationSql);
    await pool.query(migrationSql);

    const tblCheck = await pool.query(`
      SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename
    `);
    assert.equal(tblCheck.rows.length, 26, `Expected 26 tables after migration, got ${tblCheck.rows.length}`);
    assert(tblCheck.rows.every((r) => r.rowsecurity === true), "RLS enabled on all 26 tables");
    const pubGrants = await pool.query(`
      SELECT table_name, privilege_type FROM information_schema.role_table_grants
      WHERE table_schema = 'public' AND grantee = 'PUBLIC'
    `);
    assert.equal(pubGrants.rows.length, 0, "Zero PUBLIC table grants permitted across all 26 tables");
    const preserved = await pool.query(`SELECT id FROM users WHERE id = 'u_legacy_preserved'`);
    assert.equal(preserved.rows.length, 1, "Existing records preserved during migration");
    await pool.query("DROP TABLE IF EXISTS " + legacy24.join(", ") + ", revoked_tokens, security_rate_limits CASCADE");
    await pool.end();
    console.log("  [PASS] Idempotent 24 -> 26 table migration + RLS + 0 PUBLIC grants + repeat execution");

    // 3. Test live production server: durable revocation & durable rate limit across server RESTART
    const secret = crypto.randomBytes(32).toString("hex");
    const issuer = "https://fbyjrfrejgzcpqtdwudu.supabase.co/auth/v1";
    const apiPort = 54600 + Math.floor(Math.random() * 500);
    const base = `http://127.0.0.1:${apiPort}`;

    srv = spawnProdServer({ port: apiPort, dbUrl, dataDir, secret, ca });
    await waitForServer(srv, base);

    const userTok = jwt.sign(
      { sub: "u_pg_resil", email: "resil@example.invalid", role: "authenticated", iss: issuer, aud: "authenticated", email_confirmed_at: new Date().toISOString(), app_metadata: { provider: "google" } },
      secret,
      { expiresIn: "15m" }
    );
    assert.equal((await fetch(`${base}/api/profile`, { headers: { Authorization: `Bearer ${userTok}` } })).status, 200, "Initial PG auth succeeds");

    // Logout persists revocation in PG revoked_tokens
    const out1 = await fetch(`${base}/api/auth/logout`, { method: "POST", headers: { Authorization: `Bearer ${userTok}` } });
    assert.equal(out1.status, 200);
    const out1Json = await out1.json();
    assert.equal(out1Json.browserSessionCleared, true);
    assert.equal(out1Json.tokenRevoked, true);

    // Exhaust durable rate limit on /api/auth/login (limit=10/min)
    for (let i = 0; i < 10; i++) {
      const r = await fetch(`${base}/api/auth/login`, { method: "POST" });
      assert.equal(r.status, 410, `Attempt ${i + 1} returns 410 before limit`);
    }
    assert.equal((await fetch(`${base}/api/auth/login`, { method: "POST" })).status, 429, "11th attempt blocked with 429");

    // Restart backend server completely cleanly (fresh Node process = empty in-memory maps!)
    srv.kill();
    await new Promise((r) => setTimeout(r, 300));
    srv = spawnProdServer({ port: apiPort, dbUrl, dataDir, secret, ca });
    await waitForServer(srv, base);

    assert.equal((await fetch(`${base}/api/profile`, { headers: { Authorization: `Bearer ${userTok}` } })).status, 401, "Revoked token stays rejected (401) across backend restart");
    assert.equal((await fetch(`${base}/api/auth/login`, { method: "POST" })).status, 429, "Durable rate limit stays enforced (429) across backend restart");
    console.log("  [PASS] Durable revocation (401) & durable critical rate limit (429) survive backend restart");

    // 4. Outage simulation (DB-01 + fail-closed logout): stop PG16 while server stays up
    pgStop();
    // Force pool to notice outage on a logout attempt -> honest 503 with browserSessionCleared=true, tokenRevoked=false
    const tok2 = jwt.sign(
      { sub: "u_pg_resil2", email: "resil2@example.invalid", role: "authenticated", iss: issuer, aud: "authenticated", email_confirmed_at: new Date().toISOString(), app_metadata: { provider: "google" } },
      secret,
      { expiresIn: "15m" }
    );
    const outDuringOutage = await fetch(`${base}/api/auth/logout`, { method: "POST", headers: { Authorization: `Bearer ${tok2}` } });
    assert.equal(outDuringOutage.status, 503, "Logout during DB outage returns honest 503 instead of false 200");
    const outOutageJson = await outDuringOutage.json();
    assert.equal(outOutageJson.browserSessionCleared, true, "Browser session cookie clearance still reported");
    assert.equal(outOutageJson.tokenRevoked, false, "Token revocation honestly reported false on DB outage");
    assert(outDuringOutage.headers.get("set-cookie")?.includes("token=;"), "Browser Set-Cookie cleared even during DB outage");
    assert.equal((await fetch(`${base}/api/profile`, { headers: { Authorization: `Bearer ${tok2}` } })).status, 503, "API fails closed (503) during PG outage");

    // Restart PG16 WITHOUT restarting Node -> bounded recovery probe restores PG availability automatically!
    pgStart();
    let recovered = false;
    for (let i = 0; i < 20; i++) {
      const st = await (await fetch(`${base}/api/status`)).json();
      if (st?.paymentHealth?.pgPersistence === true) { recovered = true; break; }
      await new Promise((r) => setTimeout(r, 1000));
    }
    assert.equal(recovered, true, "Backend auto-recovered PG availability without Node restart");
    assert.equal((await fetch(`${base}/api/profile`, { headers: { Authorization: `Bearer ${tok2}` } })).status, 401, "In-memory revoked tok2 stays blocked after recovery");
    const tok3 = jwt.sign(
      { sub: "u_pg_resil3", email: "resil3@example.invalid", role: "authenticated", iss: issuer, aud: "authenticated", email_confirmed_at: new Date().toISOString(), app_metadata: { provider: "google" } },
      secret,
      { expiresIn: "15m" }
    );
    assert.equal((await fetch(`${base}/api/profile`, { headers: { Authorization: `Bearer ${tok3}` } })).status, 200, "Authenticated API works immediately after automatic PG recovery");
    console.log("  [PASS] Fail-closed outage behavior, honest 503 logout, and auto-recovery without Node restart");

    console.log("------------------------------------------------------");
    console.log("PG16 MIGRATION, RECOVERY & DURABILITY: ALL PASSED");
  } finally {
    if (srv) try { srv.kill(); } catch {}
    try { pgStop(); } catch {}
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
  }
})().catch((err) => {
  console.error("[FAIL]", err);
  process.exit(1);
});
