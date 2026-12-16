const test = require("node:test");
const assert = require("node:assert/strict");
const { createPostgresPairingStore } = require("../backend/extension-pairing");

test("seals sessions and binds redemption to the issued account and code", async () => {
  let row;
  const db = {
    async issueExtensionPairing(account_id, codeHash, sealed_session) {
      row = { account_id, codeHash, sealed_session };
      return 1234;
    },
    async consumeExtensionPairing(codeHash) {
      if (row?.codeHash !== codeHash) return null;
      const entry = row;
      row = null;
      return entry;
    }
  };
  const store = createPostgresPairingStore(db, "ab".repeat(32));
  const issued = await store.issue("account", "fixture-token");
  assert.match(issued.code, /^[A-F0-9]{24}$/);
  assert.equal(issued.expiresAt, 1234);
  assert.equal(row.sealed_session.includes("fixture-token"), false);
  const attempts = await Promise.all(Array.from({ length: 16 }, () => store.consume(issued.code)));
  assert.deepEqual(attempts.filter(Boolean), [{ accountId: "account", token: "fixture-token" }]);
  const modified = await store.issue("account", "fixture-token");
  row.account_id = "another-account";
  await assert.rejects(store.consume(modified.code));
});

test("fails closed without encryption configuration or a working database", async () => {
  const db = { async consumeExtensionPairing() { throw new Error("database unavailable"); } };
  await assert.rejects(createPostgresPairingStore(db, "").issue("account", "token"));
  await assert.rejects(createPostgresPairingStore(db, "ab".repeat(32)).consume("A".repeat(24)));
});
