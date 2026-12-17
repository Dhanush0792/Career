const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const vm = require("node:vm");
const source = process.env.JXA_SYNC_BASE
  ? require("node:child_process").execFileSync("git", ["show", process.env.JXA_SYNC_BASE + ":frontend/shared-shell.js"], { encoding: "utf8" })
  : readFileSync("frontend/shared-shell.js", "utf8");
const section = (start, end) => source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start)));
const fixture = { id: "default", fullName: "Fixture User", email: "fixture@example.test" };
const draft = { profile: fixture, profiles: { default: fixture }, activeProfileId: "default", version: 1, pending: true };
const saved = { ...draft, version: 2, pending: false, profiles: { default: { email: fixture.email, fullName: fixture.fullName, id: "default" } } };

function harness(read) {
  const store = new Map([["jxa_user_email", fixture.email], ["jxa_local_state", JSON.stringify(draft)]]);
  const ctx = vm.createContext({
    localStorage: { getItem: key => store.get(key) ?? null },
    safeSetItem: (key, value) => store.set(key, value),
    getSessionPasscode: () => "", ensureFreshAuthToken: async () => "synthetic",
    fetch: read, SYNC_API: "https://example.test/api", updatePendingSyncTopbarState: () => {},
    _saveProfileQueue: Promise.resolve()
  });
  vm.runInContext([
    section("function sanitizeProfileForStorage(", "// ── IndexedDB Binary"),
    section("async function loadProfile(", "let profileSyncIssue = null;"),
    section("let profileSyncIssue = null;", "function updatePendingSyncTopbarState("),
    section("function saveProfile(profileData)", "async function setActiveProfile(")
  ].join("\n"), ctx);
  // Use the production load and equality functions. Stub presentation and transport.
  return { store, load: opts => ctx.loadProfile(opts), save: value => ctx.saveProfile(value) };
}

(async () => {
  const confirmed = harness(async () => ({ ok: true, json: async () => structuredClone(saved) }));
  assert.equal((await confirmed.load()).pending, false);
  assert.equal(JSON.parse(confirmed.store.get("jxa_local_state")).version, 2);
  let attempts = 0;
  const replay = harness(async (_url, options) => {
    if (options.method === "POST") {
      attempts++;
      return { status: 409, ok: false, json: async () => ({ code: "PROFILE_CONFLICT" }) };
    }
    return { ok: true, json: async () => structuredClone(saved) };
  });
  replay.store.set("jxa_local_profiles", JSON.stringify(draft.profiles));
  assert.equal((await replay.save(fixture)).syncedToCloud, true);
  assert.equal(attempts, 1);

  const different = { ...saved, profiles: { default: { ...fixture, fullName: "Cloud edit" } } };
  const conflict = harness(async () => ({ ok: true, json: async () => structuredClone(different) }));
  assert.equal((await conflict.load()).syncStatus, "conflict");
  assert.equal(JSON.parse(conflict.store.get("jxa_local_state")).profile.fullName, fixture.fullName);

  let release;
  let entered;
  const started = new Promise(resolve => { entered = resolve; });
  const slow = harness(() => new Promise(resolve => { release = resolve; entered(); }));
  const loading = slow.load({ preferServer: true });
  await started;
  const latest = { ...draft, profile: { ...fixture, fullName: "Edited after fetch" } };
  slow.store.set("jxa_local_state", JSON.stringify(latest));
  release({ ok: true, json: async () => structuredClone(saved) });
  assert.equal((await loading).profile.fullName, latest.profile.fullName);
  assert.equal(JSON.parse(slow.store.get("jxa_local_state")).pending, true);
  console.log("PASS lost save acknowledgement reconciles, real conflicts preserve drafts, delayed reads preserve newer edits");
})().catch(error => { console.error(error.message); process.exitCode = 1; });
