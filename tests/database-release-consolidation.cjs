const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { randomBytes, randomUUID } = require("node:crypto");
const { mkdtempSync, readFileSync, writeFileSync, unlinkSync } = require("node:fs");
const net = require("node:net");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { Pool } = require("../backend/node_modules/pg");
const { claim } = require("../backend/marketing-delivery");

const root = "backend/migrations/";
const read = file => readFileSync(root + file, "utf8").replace(/\r\n/g, "\n");
const order = ["02_extension_pairing_sessions.sql", "03_extension_device_sessions.sql",
  "03_marketing_dry_run.sql", "04_marketing_delivery.sql", "05_marketing_delivery_provider.sql"];
const expected = ["extension_pairing_sessions", "extension_device_sessions",
  "extension_device_renewal_history", "extension_revoked_google_sessions", "marketing_workspace",
  "marketing_contacts", "marketing_templates", "marketing_deliveries", "marketing_reports"].sort();
const baseline = [...read("01_enable_rls.sql").matchAll(/ALTER TABLE IF EXISTS (\w+) ENABLE ROW LEVEL SECURITY;/g)]
  .map(match => match[1]);
const bundle = read("production-release/apply.sql");
const preflight = read("production-release/preflight.sql");
const postflight = read("production-release/postflight.sql");
const temporary = mkdtempSync(join(tmpdir(), "jxa-release-db-"));
const cluster = join(temporary, "cluster");
const password = randomBytes(20).toString("hex");
let admin, original, bundled, started = false;

const run = (program, args) => execFileSync(program, args, {
  stdio: program === "pg_ctl" ? "ignore" : "pipe", windowsHide: true, timeout: 45000
});

async function init(db) {
  assert.equal(baseline.length, 26);
  for (const name of baseline) {
    // Match the existing users FK type and use minimal inert tables for the rest.
    await db.query(`CREATE TABLE public.${name} (id varchar(255) PRIMARY KEY, fixture text);
      ALTER TABLE public.${name} ENABLE ROW LEVEL SECURITY`);
  }
  await db.query("CREATE SEQUENCE public.fixture_sequence");
  await db.query("INSERT INTO public.users VALUES ('u1','original-1'),('u2','original-2'),('u3','original-3')");
  return (await db.query("SELECT * FROM users ORDER BY id")).rows;
}

function verify(result, tables) {
  assert.equal(result.executing_role, "postgres");
  assert.equal(result.public_table_count, tables);
  assert.equal(result.user_count, 3);
  assert.equal(result.ordinary_api_role_count, 2);
  assert.deepEqual(result.present_release_tables, tables === 26 ? [] : expected);
  for (const name of ["privileged_api_roles", "missing_baseline_tables", "unexpected_tables",
    "tables_without_rls", "api_privilege_violations", "postgres_runtime_access_gaps"]) {
    assert.deepEqual(result[name], [], name);
  }
}

async function checkResults(db, users) {
  const [, , inventory, provider, constraint, index, workspace] = await db.query(postflight);
  verify(inventory.rows[0], 35);
  assert.deepEqual(provider.rows, [{ is_nullable: "NO", column_default: "'resend'::text" }]);
  assert.match(constraint.rows[0].provider_constraint, /resend.*gmail/);
  assert.equal(index.rows[0].indexname, "marketing_provider_due");
  assert.equal(workspace.rows[0].workspace_row_count, 1);
  assert.deepEqual((await db.query("SELECT * FROM users ORDER BY id")).rows, users);
}

async function mockQueue(db) {
  const contact = randomUUID();
  await db.query("INSERT INTO marketing_contacts (id,email,segment,consent_version) VALUES ($1,'fixture@example.test','remote','v1')", [contact]);
  const message = provider => db.query(`INSERT INTO marketing_deliveries
    (campaign_id,contact_id,subject,body,landing,due_at,provider) VALUES ($1,$2,'Fixture','No send','https://example.test',now(),$3)
    RETURNING id`, [randomUUID(),contact,provider]);
  const gmail = (await message("gmail")).rows[0].id;
  const resend = (await message("resend")).rows[0].id;
  await assert.rejects(message("invalid"), { code: "23514" });
  await db.query("UPDATE marketing_workspace SET state=jsonb_set(state,'{paused}','false')");
  for (const [name,id] of [["gmail",gmail],["resend",resend]]) {
    const client = await db.connect();
    try {
      await client.query("BEGIN");
      const row = await claim(client,name);
      assert.equal(row.id,id);
      assert.equal(row.provider,name);
      assert.equal(await claim(client,name),undefined);
      await client.query("COMMIT");
    } finally { client.release(); }
  }
  await db.query("UPDATE marketing_workspace SET state=jsonb_set(state,'{paused}','true')");
}

(async () => {
  const markers = [...bundle.matchAll(/^-- BEGIN SOURCE (\S+)\n([\s\S]*?)\n-- END SOURCE \1$/gm)];
  assert.deepEqual(markers.map(match => match[1]), order);
  for (const [,name,body] of markers) {
    assert.equal(body, read(name).trim().replace(/^BEGIN;\n/,"").replace(/\nCOMMIT;$/,""));
  }
  const listener = net.createServer();
  await new Promise(resolve => listener.listen(0, "127.0.0.1", resolve));
  const port = listener.address().port;
  await new Promise(resolve => listener.close(resolve));
  const pw = join(temporary, "fixture-password");
  writeFileSync(pw,password,{ mode: 0o600 });
  try {
    run("initdb", ["-D",cluster,"-U","postgres","--auth=scram-sha-256","--pwfile="+pw,"--locale=C","-E","UTF8"]);
  } finally { unlinkSync(pw); }
  run("pg_ctl", ["-D",cluster,"-l",join(temporary,"pg.log"),"-o","-h 127.0.0.1 -p "+port,"-w","start"]);
  started = true;
  const pool = database => new Pool({ host:"127.0.0.1",port,user:"postgres",password,database });
  admin = pool("postgres");
  await admin.query("CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE inherited_api");
  await admin.query("CREATE DATABASE original_migrations");
  await admin.query("CREATE DATABASE bundled_migrations");
  original = pool("original_migrations");
  bundled = pool("bundled_migrations");
  const originalUsers = await init(original);
  const bundledUsers = await init(bundled);
  verify((await original.query(preflight))[2].rows[0],26);
  const preProviderId = randomUUID();
  for (let run = 0; run < 2; run++) {
    for (const file of order) {
      if (run === 0 && file === order.at(-1)) {
        const contact = randomUUID();
        await original.query("INSERT INTO marketing_contacts (id,email,segment,consent_version) VALUES ($1,'legacy@example.test','remote','v1')", [contact]);
        await original.query(`INSERT INTO marketing_deliveries (id,campaign_id,contact_id,subject,body,landing,due_at)
          VALUES ($1,$2,$3,'Pre-provider fixture','No send','https://example.test',now())`, [preProviderId,randomUUID(),contact]);
      }
      await original.query(read(file));
    }
    await checkResults(original,originalUsers);
    assert.deepEqual((await original.query("SELECT provider,status FROM marketing_deliveries WHERE id=$1",
      [preProviderId])).rows, [{ provider: "resend", status: "queued" }]);
  }
  console.log("PASS five source migrations twice in exact dependency order, 26 → 35 tables, three existing rows unchanged");
  verify((await bundled.query(preflight))[2].rows[0],26);
  await bundled.query("GRANT SELECT (fixture) ON users TO anon; GRANT USAGE ON SEQUENCE fixture_sequence TO authenticated");
  assert.deepEqual((await bundled.query(preflight))[2].rows[0].api_privilege_violations, [
    "anon:users:column", "authenticated:fixture_sequence:sequence"
  ]);
  await bundled.query("REVOKE SELECT (fixture) ON users FROM anon; REVOKE USAGE ON SEQUENCE fixture_sequence FROM authenticated");
  // A realistic inherited default grant passes the baseline scan but must fail the postcondition.
  await bundled.query("GRANT inherited_api TO anon; ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO inherited_api");
  const connection = await bundled.connect();
  try {
    await assert.rejects(connection.query(bundle), /postcondition failed/);
    await connection.query("ROLLBACK");
  } finally { connection.release(); }
  verify((await bundled.query(preflight))[2].rows[0],26);
  await bundled.query("ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE SELECT ON TABLES FROM inherited_api; REVOKE inherited_api FROM anon");
  await bundled.query(bundle);
  await checkResults(bundled,bundledUsers);
  await mockQueue(bundled);
  const deliveriesBefore = (await bundled.query("SELECT id,status,provider FROM marketing_deliveries ORDER BY id")).rows;
  await bundled.query(bundle);
  await checkResults(bundled,bundledUsers);
  assert.deepEqual((await bundled.query("SELECT id,status,provider FROM marketing_deliveries ORDER BY id")).rows,deliveriesBefore);
  console.log("PASS SQL Editor bundle twice, failed-postcondition transaction rollback, RLS and effective table/column/sequence privileges");
  console.log("PASS real provider-scoped claims in PostgreSQL, existing delivery rows preserved, zero email calls");
})().catch(error => {
  console.error(error.name + ": " + error.message);
  process.exitCode = 1;
}).finally(async () => {
  for (const db of [original,bundled,admin]) if (db) await db.end();
  if (started) run("pg_ctl", ["-D",cluster,"-m","fast","-w","stop"]);
});

