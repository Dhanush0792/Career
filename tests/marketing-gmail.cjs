const assert = require("node:assert/strict");
const { buildProvider } = require("../backend/marketing-delivery");
const { validateProductionConfig } = require("../backend/production-config");
const env = {
  MARKETING_EMAIL_PROVIDER: "gmail", MARKETING_LIVE_ENABLED: "1",
  MARKETING_GMAIL_CLIENT_ID: "synthetic-client", MARKETING_GMAIL_CLIENT_SECRET: "synthetic-secret",
  MARKETING_GMAIL_REFRESH_TOKEN: "synthetic-refresh",
  MARKETING_UNSUBSCRIBE_SECRET: "x".repeat(32), MARKETING_SENDER_DISCLOSURE: "Synthetic sender",
  MARKETING_PUBLIC_API_ORIGIN: "https://fixture.example.test"
};
const scope = "https://www.googleapis.com/auth/gmail.send";
const token = { access_token: "mock-access", token_type: "Bearer", scope, expires_in: 3600 };
const message = {
  id: "3531ca53-ea50-4c17-87bf-ce7c53a4f81b",
  email: "subscriber@example.test", subject: "Résumé review tips", text: "Fixture only.",
  unsubscribe: "https://fixture.example.test/api/marketing/unsubscribe?token=fixture"
};
function fake({ auth = token, authStatus = 200, send = { id: "123abc" }, sendStatus = 200, disconnect = false } = {}) {
  const calls = [];
  const provider = buildProvider(env, async (url, options) => {
    calls.push({ url, options });
    if (url === "https://oauth2.googleapis.com/token") {
      assert.equal(new URLSearchParams(options.body).get("grant_type"), "refresh_token");
      return { ok: authStatus === 200, status: authStatus, json: async () => auth };
    }
    assert.equal(url, "https://gmail.googleapis.com/gmail/v1/users/missionhousehq%40gmail.com/messages/send");
    assert.equal(options.headers.Authorization, "Bearer mock-access");
    if (disconnect) throw new Error("mock transport failure");
    return { ok: sendStatus === 200, status: sendStatus, json: async () => send };
  });
  return { provider, calls };
}
(async () => {
  assert.equal(buildProvider({ ...env, MARKETING_LIVE_ENABLED: "0" }), null);
  assert.equal(buildProvider({ ...env, MARKETING_GMAIL_REFRESH_TOKEN: "" }), null);
  const production = { ...env, DATABASE_URL: "postgresql://fixture@db.example.test/jobxapply",
    JWT_SECRET: "x".repeat(32), SUPABASE_JWT_SECRET: "y".repeat(32),
    MARKETING_SCHEDULER_SECRET: "z".repeat(32), ALLOWED_EXTENSION_IDS: "a".repeat(32) };
  assert.deepEqual(validateProductionConfig(production), []);
  assert(validateProductionConfig({ ...production, MARKETING_GMAIL_REFRESH_TOKEN: "" }).length);
  const { provider, calls } = fake();
  assert.equal(provider.name, "gmail");
  assert.deepEqual(await provider.send(message), { status: "accepted", providerId: "gmail:123abc" });
  const decoded = Buffer.from(JSON.parse(calls[1].options.body).raw, "base64url").toString("utf8");
  assert.match(decoded, /<missionhousehq@gmail\.com>/);
  assert.match(decoded, /\r\nTo: subscriber@example\.test\r\n/);
  assert.match(decoded, /\r\nList-Unsubscribe-Post: List-Unsubscribe=One-Click\r\n/);
  assert(decoded.includes("List-Unsubscribe: <" + message.unsubscribe + ">"));
  assert(decoded.includes("Message-ID: <jobxapply-" + message.id + "@gmail.com>"));
  assert.equal(Buffer.from(decoded.split("\r\n\r\n")[1], "base64").toString(), message.text);
  await provider.send(message);
  assert.equal(calls.filter(call => call.url.includes("/token")).length, 1);
  assert.deepEqual(await provider.send({ ...message, email: "a@example.test\r\nBcc: other@example.test" }), { status: "failed" });
  assert.equal(calls.length, 3);
  for (const [config, status, count] of [
    [{ authStatus: 400 }, "failed", 1], [{ authStatus: 503 }, "retry", 1],
    [{ auth: { ...token, scope: "openid" } }, "failed", 1],
    [{ sendStatus: 429 }, "unknown", 2], [{ sendStatus: 503 }, "unknown", 2],
    [{ send: {} }, "unknown", 2], [{ disconnect: true }, "unknown", 2]
  ]) {
    const mocked = fake(config);
    assert.deepEqual(await mocked.provider.send(message), { status });
    assert.equal(mocked.calls.length, count);
  }
  console.log("PASS Gmail mocked OAuth, MIME, acceptance-only, kill switch, and no ambiguous send replay");
})().catch(error => { console.error(error.message); process.exitCode = 1; });
