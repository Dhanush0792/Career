const assert = require("node:assert/strict");
const { apply, tick, summary } = require("../backend/marketing-dry-run");

const start = Date.parse("2026-12-16T10:00:00Z");
let state = { paused: true, campaigns: [], recipients: [], opportunities: [] };
const create = channel => apply(state, {
  action: "create", name: "Career switch support", text: "Compare a role with your saved experience.",
  channel, segment: "switcher", landing: "/ats-checker.html"
}, start);
const add = email => apply(state, { action: "recipient", email, segment: "switcher", consent: true }, start);
assert.throws(() => add("person@example.com"), RangeError);
add("One@example.test");
assert.throws(() => add("one@example.test"), RangeError);
add("two@example.test");
create("email");
const { id, landing } = state.campaigns[0];
assert.equal(new URL(landing).searchParams.get("utm_campaign"), id);
assert.throws(() => apply(state, { action: "schedule", id, dueAt: new Date(start).toISOString() }), RangeError);
apply(state, { action: "approve", id });
add("late@example.test");
apply(state, { action: "schedule", id, dueAt: new Date(start + 1000).toISOString() });
apply(state, { action: "suppress", email: "two@example.test" });
assert.equal(tick(state, start + 1000), false);
apply(state, { action: "resume" });
assert.equal(tick(state, start), false);
state = JSON.parse(JSON.stringify(state));
assert.equal(tick(state, start + 1000), true);
assert.equal(tick(state, start + 2000), false);
assert.deepEqual(state.campaigns[0].deliveries.map(item => item.status), ["simulated", "suppressed"]);
assert.deepEqual(summary(state, start + 2000).weekly, { simulated: 1, suppressed: 1 });
create("linkedin");
const social = state.campaigns[1].id;
apply(state, { action: "approve", id: social });
apply(state, { action: "schedule", id: social, dueAt: new Date(start).toISOString() });
tick(state, start);
assert.equal(state.campaigns[1].status, "manual_publish_ready");
create("email");
apply(state, { action: "cancel", id: state.campaigns[2].id });
assert.equal(tick(state, start + 2000), false);
assert.equal(state.campaigns[2].status, "cancelled");
assert.throws(() => apply(state, { action: "opportunity", category: "campus", url: "https://example.test" }), RangeError);
console.log("PASS dry-run campaign lifecycle, consent snapshot, suppression, deduplication, pause, cancellation, state reload, UTM and reports");

const { buildProvider } = require("../backend/marketing-delivery");
(async () => {
  const env = {
    MARKETING_LIVE_ENABLED: "1", MARKETING_RESEND_API_KEY: "mock",
    MARKETING_EMAIL_FROM: "JobXApply <marketing@example.test>",
    MARKETING_PUBLIC_API_ORIGIN: "https://api.example.test",
    MARKETING_RESEND_WEBHOOK_SECRET: "whsec_" + Buffer.alloc(32, 1).toString("base64"),
    MARKETING_UNSUBSCRIBE_SECRET: "x".repeat(32), MARKETING_SENDER_DISCLOSURE: "Test only"
  };
  assert.equal(buildProvider({}, fetch), null);
  assert.equal(buildProvider({ ...env, MARKETING_RESEND_WEBHOOK_SECRET: "" }, fetch), null);
  assert.equal(buildProvider({ ...env, RESEND_API_KEY: env.MARKETING_RESEND_API_KEY }, fetch), null);
  const call = { id: "fixture", email: "member@example.test", subject: "Fixture",
    text: "Test only", unsubscribe: "https://api.example.test/unsubscribe" };
  const adapter = (status, payload) => buildProvider(env, async (url, options) => {
    assert.equal(url, "https://api.resend.com/emails");
    assert.equal(options.headers["Idempotency-Key"], "marketing-fixture");
    assert.equal(JSON.parse(options.body).headers["List-Unsubscribe-Post"], "List-Unsubscribe=One-Click");
    return { status, ok: status === 200, json: async () => payload };
  });
  assert.deepEqual(await adapter(200, { id: "mock-accepted" }).send(call), { status: "accepted", providerId: "mock-accepted" });
  assert.deepEqual(await adapter(200, {}).send(call), { status: "unknown" });
  assert.deepEqual(await adapter(429).send(call), { status: "retry" });
  assert.deepEqual(await adapter(422).send(call), { status: "failed" });
  assert.deepEqual(await adapter(503).send(call), { status: "unknown" });
  console.log("PASS provider kill switch, durable idempotency header, unsubscribe headers and response classification");
})().catch(error => { console.error(error.message); process.exitCode = 1; });
