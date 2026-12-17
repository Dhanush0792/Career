const assert = require("node:assert/strict");
const { randomBytes, randomUUID } = require("node:crypto");
const { execFileSync, spawn, spawnSync } = require("node:child_process");
const { once } = require("node:events");
const { mkdtempSync, readFileSync, rmSync, writeFileSync } = require("node:fs");
const http = require("node:http");
const { tmpdir } = require("node:os");
const { join, resolve } = require("node:path");
const { setTimeout: delay } = require("node:timers/promises");
const { Pool } = require("../backend/node_modules/pg");
const jwt = require("../backend/node_modules/jsonwebtoken");
const configureFixtureTls = require("./fixtures/postgres-tls.cjs");

const root = resolve(__dirname, "..");
const directory = mkdtempSync(join(tmpdir(), "jxa-workload-"));
const cluster = join(directory, "cluster");
const pgPort = 53300 + Math.floor(Math.random() * 1000);
const apiPort = pgPort + 1000;
const base = "http://127.0.0.1:" + apiPort;
const password = randomBytes(24).toString("hex");
const googleKey = randomBytes(48).toString("hex");
const schedulerKey = randomBytes(32).toString("hex");
const webOrigin = "https://jobxapply.netlify.app";
const id = "abcdefghijklmnopabcdefghijklmnop";
const extensionOrigin = "chrome-extension://" + id;
const authOrigin = "https://workload.example.invalid";
const fixtureDatabase = new URL(`postgresql://127.0.0.1:${pgPort}/postgres`);
fixtureDatabase.username = "fixture";
fixtureDatabase.password = password;
const dbUrl = fixtureDatabase.href;
const files = new Map(["/index.html", "/pricing.html", "/features.html"].map(route =>
  [route, readFileSync(join(root, "frontend", route.slice(1)))]));
const staticServer = http.createServer((req, res) => {
  const body = files.get(req.url);
  res.writeHead(body ? 200 : 404, { "Content-Type": "text/html; charset=utf-8" }).end(body);
});
let child, pool, pgStarted = false, ca, staticBase;
const serviceLogs = [];

function pgCommand(command, args) {
  execFileSync(command, args, { cwd: root, stdio: command === "pg_ctl" ? "ignore" : "pipe", windowsHide: true, timeout: 40000 });
}

function mint(index, provider = "google") {
  return jwt.sign({ sub: "workload-" + index, email: `candidate-${index}@example.invalid`, role: "authenticated",
    iss: authOrigin + "/auth/v1", aud: "authenticated", session_id: randomUUID(),
    app_metadata: { provider }, email_confirmed_at: "2026-01-01T00:00:00Z" }, googleKey, { expiresIn: "15m" });
}

const backendEnv = {
  NODE_ENV: "production", PORT: String(apiPort), DATABASE_URL: dbUrl,
  JWT_SECRET: randomBytes(48).toString("hex"), SUPABASE_JWT_SECRET: googleKey, SUPABASE_URL: authOrigin,
  ALLOWED_EXTENSION_IDS: id, ALLOWED_ORIGINS: webOrigin, EXTENSION_PAIRING_KEY: randomBytes(32).toString("hex"),
  ADMIN_EMAILS: "candidate-admin@example.invalid", ENABLE_PUBLIC_CHECKOUT: "false", MARKETING_LIVE_ENABLED: "0",
  MARKETING_SCHEDULER_SECRET: schedulerKey,
  SystemRoot: process.env.SystemRoot, PATH: process.env.PATH
};

async function call(route, token, body, origin, method = body === undefined ? "GET" : "POST") {
  const start = performance.now();
  const response = await fetch((files.has(route) ? staticBase : base) + route, {
    method, signal: AbortSignal.timeout(6000),
    headers: {
      ...(token ? { Authorization: "Bearer " + token } : {}),
      ...(origin ? { Origin: origin } : {}),
      ...(body !== undefined ? { "Content-Type": "application/json" } : {})
    },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const bytes = Buffer.from(await response.arrayBuffer());
  return { status: response.status, headers: response.headers, bytes, ms: performance.now() - start,
    json: () => JSON.parse(bytes.toString("utf8")) };
}

async function ready() {
  for (let attempt = 0; attempt < 75; attempt++) {
    if (child.exitCode !== null) throw new Error("Production fixture exited");
    if (await call("/readyz").then(r => r.status === 200, () => false)) return;
    await delay(200);
  }
  throw new Error("Production fixture did not become ready");
}

async function startBackend() {
  child = spawn(process.execPath, [join(root, "backend/sync-server.js")], {
    cwd: root, env: { ...backendEnv, DB_SSL_CA_CERT: ca }, windowsHide: true, stdio: ["ignore", "pipe", "pipe"]
  });
  child.stdout.setEncoding("utf8");
  let remainder = "";
  child.stdout.on("data", chunk => {
    const lines = (remainder + chunk).split(/\r?\n/);
    remainder = lines.pop();
    for (const line of lines) {
      if (line.startsWith('{"event":"service_metrics"')) serviceLogs.push(JSON.parse(line));
    }
  });
  child.stderr.resume();
  await ready();
}

async function stopBackend() {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  const exited = once(child, "exit");
  child.kill();
  await exited;
}

const legal = { acceptTerms: true, acceptPrivacy: true, ageConfirmed18Plus: true, analyticsOptIn: false };
const description = "We are hiring a software engineer to design and maintain web applications. Required qualifications include at least three years of professional development experience, JavaScript, Node.js and PostgreSQL. Responsibilities include testing APIs, diagnosing production issues and collaborating with product designers. Experience with accessibility and security best practices is preferred.";
const draft = { fullName: "Synthetic Candidate", email: "document@example.invalid",
  summary: "Software developer with experience building web applications.", skills: "JavaScript, Node.js, PostgreSQL" };
const apps = i => [{ id: "workload-" + i, jobTitle: "Fixture role " + i, company: "Synthetic company", status: "applied" }];

async function initialize(i) {
  const token = mint(i);
  assert.equal((await call("/api/profile", token)).status, 200);
  assert.equal((await call("/api/legal/accept", token, legal)).status, 200);
  return token;
}

function percentile(values, proportion) {
  return values.length ? Math.round(values[Math.ceil(values.length * proportion) - 1] * 10) / 10 : null;
}

async function runPhase(vus, durationMs, label, admin, paceMs = 250) {
  const times = [];
  const operations = {};
  const status = {};
  let timeouts = 0;
  const start = performance.now();
  const deadline = start + durationMs;
  const observe = async (name, operation) => {
    let code;
    try {
      const result = await operation();
      code = result.status;
      times.push(result.ms);
    } catch (error) {
      if (["TimeoutError", "AbortError"].includes(error.name)) timeouts++;
      code = "error";
    }
    status[code] = (status[code] || 0) + 1;
    const outcome = operations[name] ||= { total: 0, unexpected: 0 };
    outcome.total++;
    if (code !== 200) outcome.unexpected++;
  };
  const queryMs = [];
  let peakConnections = 0;
  const sampleDb = async () => {
    const started = performance.now();
    const data = await pool.query("SELECT count(*)::int AS connections FROM pg_stat_activity WHERE datname = current_database()");
    queryMs.push(performance.now() - started);
    peakConnections = Math.max(peakConnections, data.rows[0].connections);
  };
  const monitor = (async () => {
    do { await sampleDb(); await delay(250); } while (performance.now() < deadline);
  })();
  const tasks = vus.map(async ({ token, number, extension, sequence }) => {
    let step = number;
    while (performance.now() < deadline) {
      const variant = step++ % 9;
      let entry;
      switch (variant) {
        case 0: entry = ["public", () => call("/index.html")]; break;
        case 1: entry = ["profile_read", () => call("/api/profile", token)]; break;
        case 2: entry = ["profile_write", () => call("/api/profile", token, { profile: { fullName: "Synthetic " + number } })]; break;
        case 3: entry = ["tracker_read", () => call("/api/tracker", token)]; break;
        case 4: entry = ["tracker_write", () => call("/api/tracker", token, { applications: apps(number) })]; break;
        case 5: entry = ["ats", () => call("/api/ats/analyze", token, { jdText: description, profile: draft })]; break;
        case 6: entry = sequence.resumeAttempts++ < 4
          ? ["resume_preview", () => call("/api/resume/generate", token, { templateId: "F01", draft, preview: true })]
          : ["public", () => call("/features.html")]; break;
        case 7: entry = sequence.coverAttempts++ < 4
          ? ["cover_preview", () => call("/api/cover-letter/generate", token, { templateId: "01", data: draft, preview: true })]
          : ["public", () => call("/pricing.html")]; break;
        default: entry = ["extension_read", () => call("/api/extension/session/read?resource=profile", extension, {}, extensionOrigin)];
      }
      await observe(...entry);
      await delay(paceMs);
    }
  });
  const worker = observe("marketing_tick", () => call("/api/marketing/tick", schedulerKey, {}));
  await Promise.all([...tasks, worker, monitor]);
  const elapsed = (performance.now() - start) / 1000;
  const resources = (await call("/api/admin/system/health", admin)).json();
  times.sort((a, b) => a - b);
  queryMs.sort((a, b) => a - b);
  const total = Object.values(status).reduce((sum, count) => sum + count, 0);
  const result = { label, vu: vus.length, seconds: Math.round(elapsed * 10) / 10, paceMs, total,
    rps: Math.round(total / elapsed * 10) / 10, status, timeouts, p50Ms: percentile(times, .5),
    p95Ms: percentile(times, .95), p99Ms: percentile(times, .99), queryP95Ms: percentile(queryMs, .95),
    peakConnections, rssMb: resources.memory?.rssMb, eventLoopP99Ms: resources.eventLoopP99Ms, operations };
  console.log(JSON.stringify(result));
  assert.ok((total - (status[200] || 0)) / total <= .01, "Unexpected status threshold exceeded");
  assert.ok(timeouts === 0 && result.p95Ms <= 1500 && result.rssMb < 500 &&
    result.eventLoopP99Ms < 250, "Latency or resource threshold exceeded");
}

async function main() {
  const pw = join(directory, "pg-password");
  writeFileSync(pw, password, { mode: 0o600 });
  pgCommand("initdb", ["-D", cluster, "-U", "fixture", "--auth=scram-sha-256", "--pwfile=" + pw, "--locale=C", "-E", "UTF8"]);
  rmSync(pw);
  ca = configureFixtureTls(cluster);
  pgCommand("pg_ctl", ["-D", cluster, "-l", join(directory, "pg.log"), "-o", "-h 127.0.0.1 -p " + pgPort, "-w", "start"]);
  pgStarted = true;
  pool = new Pool({ connectionString: dbUrl, max: 2, ssl: { ca, rejectUnauthorized: true }, statement_timeout: 5000 });
  await pool.query("CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role");
  const rejected = spawnSync(process.execPath, [join(root, "backend/sync-server.js")], {
    cwd: directory, env: { ...backendEnv, DATABASE_URL: dbUrl + "?sslmode=disable" }, encoding: "utf8", timeout: 5000, windowsHide: true
  });
  assert.equal(rejected.status, 1);
  assert.match(rejected.stderr, /startup_configuration_rejected/);
  assert.ok(!rejected.stderr.includes(password));
  await startBackend();
  const migrations = ["01_enable_rls.sql", "02_extension_pairing_sessions.sql", "03_extension_device_sessions.sql",
    "03_marketing_dry_run.sql", "04_marketing_delivery.sql", "05_marketing_delivery_provider.sql"];
  const legacy = await initialize("legacy");
  for (const name of migrations) {
    const sql = readFileSync(join(root, "backend", "migrations", name), "utf8");
    await pool.query(sql);
    await pool.query(sql);
  }
  assert.equal((await call("/api/profile", legacy)).status, 200);
  const grants = await pool.query(`SELECT bool_and(c.relrowsecurity AND NOT has_table_privilege('anon', c.oid, 'SELECT,INSERT,UPDATE,DELETE')
    AND NOT has_table_privilege('authenticated', c.oid, 'SELECT,INSERT,UPDATE,DELETE')) AS protected
    FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relname IN ('extension_device_sessions','extension_pairing_sessions','marketing_contacts','marketing_workspace')`);
  assert.equal(grants.rows[0].protected, true);
  assert.equal((await pool.query("SELECT ssl FROM pg_stat_ssl WHERE pid=pg_backend_pid()")).rows[0].ssl, true);
  await new Promise(resolve => staticServer.listen(0, "127.0.0.1", resolve));
  staticBase = "http://127.0.0.1:" + staticServer.address().port;
  const admin = await initialize("admin");
  assert.equal((await call("/api/profile", mint("wrong-provider", "email"))).status, 401);
  assert.equal((await call("/api/auth/login", undefined, {})).status, 410);
  assert.equal((await call("/api/plans", undefined, undefined, "http://localhost:8000")).headers.get("access-control-allow-origin"), null);
  assert.equal((await call("/api/plans", undefined, undefined, extensionOrigin + "/")).headers.get("access-control-allow-origin"), null);
  assert.equal((await call("/api/plans", undefined, undefined, webOrigin)).headers.get("access-control-allow-origin"), webOrigin);
  assert.equal((await call("/api/plans", undefined, undefined, extensionOrigin)).headers.get("access-control-allow-origin"), extensionOrigin);
  assert.equal((await call("/api/marketing/tick", undefined, {})).status, 403);
  assert.equal((await call("/api/telemetry/hit", undefined, { metric: "x".repeat(4096) })).status, 413);
  const actors = [];
  const devices = [];
  for (let i = 0; i < 100; i++) {
    const token = await initialize(i);
    if (i < 25) {
      const issued = await call("/api/extension/pairing/issue", token, {}, webOrigin);
      assert.equal(issued.status, 200);
      const paired = await call("/api/extension/pairing/redeem", undefined,
        { code: issued.json().code, installationId: randomUUID() }, extensionOrigin);
      assert.equal(paired.status, 200);
      devices.push(paired.json().accessToken);
    }
    actors.push({ token, number: i, sequence: { coverAttempts: 0, resumeAttempts: 0 } });
  }
  for (const actor of actors) actor.extension = devices[actor.number % devices.length];
  const integrity = actors[0];
  const state = (await call("/api/profile", integrity.token)).json();
  const competing = await Promise.all(["Synthetic A", "Synthetic B"].map(fullName =>
    call("/api/profile", integrity.token, { expectedVersion: state.version || 0, profile: { fullName } })));
  assert.deepEqual(competing.map(r => r.status).sort(), [200, 409]);
  const pdf = await call("/api/resume/generate", integrity.token, { templateId: "F01", draft, format: "pdf" });
  assert.equal(pdf.status, 200);
  assert.equal(pdf.bytes.subarray(0, 5).toString(), "%PDF-");
  const cover = await call("/api/cover-letter/generate", actors[99].token, { templateId: "01", data: draft });
  assert.equal(cover.status, 200);
  assert.match(cover.json().latex, /Synthetic Candidate/);
  for (const count of [1, 5, 10, 25, 50, 100]) {
    // Rotate the cohort so repeats stay below the existing Free cover-letter allowance.
    const offset = [1, 5, 10, 25, 50, 100].indexOf(count) * 13;
    const cohort = Array.from({ length: count }, (_, i) => actors[(offset + i) % actors.length]);
    await runPhase(cohort, 2800, "progressive", admin);
  }
  // A slower per-user rate keeps this minute-long soak within real account limits.
  await runPhase(actors.slice(0, 50), 60000, "sustained", admin, 750);
  const isolated = actors[49];
  assert.equal((await call("/api/profile", isolated.token)).json().profile.fullName, "Synthetic 49");
  assert.equal((await call("/api/tracker", isolated.token)).json().applications[0]?.id, "workload-49");
  assert.equal((await call("/api/admin/system/health", isolated.token)).status, 403);
  const burstToken = await initialize("burst");
  const burst = await Promise.all(Array.from({ length: 121 }, () => call("/api/plans", burstToken)));
  const throttled = burst.filter(result => result.status === 429).length;
  assert.ok(throttled > 0);
  assert.ok(burst.every(result => [200, 429].includes(result.status)));
  assert.equal((await call("/api/profile", isolated.token)).status, 200);
  await stopBackend();
  await startBackend();
  assert.equal((await call("/api/profile", isolated.token)).json().profile.fullName, "Synthetic 49");
  assert.equal((await call("/api/tracker", isolated.token)).json().applications[0]?.id, "workload-49");
  for (const sample of serviceLogs) console.log(JSON.stringify(sample));
  console.log(JSON.stringify({ label: "rate_limit_burst", requests: burst.length, rateLimited: throttled }));
  console.log("PASS migration reapply, strict TLS, exact CORS, Google-only auth, 413, bounded burst, profile conflict, PDF/LaTeX, account isolation and restart persistence");
}

main().catch(error => {
  console.error("FAIL " + error.name + ": " + error.message.replaceAll(password, "[redacted]"));
  process.exitCode = 1;
}).finally(async () => {
  staticServer.close();
  await stopBackend();
  if (pool) await pool.end();
  if (pgStarted) pgCommand("pg_ctl", ["-D", cluster, "-m", "fast", "-w", "stop"]);
  rmSync(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 });
});
