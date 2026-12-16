const { randomBytes, createHash, createCipheriv, createDecipheriv } = require("node:crypto");

function createPostgresPairingStore(db, keyHex) {
  const key = /^[a-f0-9]{64}$/i.test(keyHex || "") ? Buffer.from(keyHex, "hex") : null;
  const digest = code => createHash("sha256").update(code).digest("hex");

  return {
    configured: Boolean(key),
    async issue(accountId, token) {
      if (!key) throw new Error("Pairing encryption is unavailable");
      const code = randomBytes(12).toString("hex").toUpperCase();
      const codeHash = digest(code);
      const iv = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", key, iv);
      cipher.setAAD(Buffer.from(JSON.stringify([accountId, codeHash])));
      const encrypted = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
      const sealed = Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64");
      const expiresAt = await db.issueExtensionPairing(accountId, codeHash, sealed);
      return { code, expiresAt };
    },
    async consume(code) {
      if (!key) throw new Error("Pairing encryption is unavailable");
      if (typeof code !== "string" || !/^[0-9A-F]{24}$/.test(code)) return null;
      const codeHash = digest(code);
      const row = await db.consumeExtensionPairing(codeHash);
      if (!row) return null;
      const sealed = Buffer.from(row.sealed_session, "base64");
      const decipher = createDecipheriv("aes-256-gcm", key, sealed.subarray(0, 12));
      decipher.setAAD(Buffer.from(JSON.stringify([row.account_id, codeHash])));
      decipher.setAuthTag(sealed.subarray(12, 28));
      const token = Buffer.concat([decipher.update(sealed.subarray(28)), decipher.final()]).toString("utf8");
      return { accountId: row.account_id, token };
    }
  };
}

module.exports = { createPostgresPairingStore };
