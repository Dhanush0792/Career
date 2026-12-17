const { createHash, randomBytes, randomUUID } = require("node:crypto");

const UUID = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const ACCESS = /^jxa_at_[A-Za-z0-9_-]{43}$/;
const RENEWAL = /^jxa_rt_[A-Za-z0-9_-]{43}$/;
const digest = value => createHash("sha256").update(value).digest("hex");

function credentials() {
  return {
    accessToken: "jxa_at_" + randomBytes(32).toString("base64url"),
    renewalToken: "jxa_rt_" + randomBytes(32).toString("base64url")
  };
}

async function revokeAccessTokenWithDb(targetDb, token) {
  if (!token || typeof token !== "string") return false;
  const clean = token.trim();
  if (!clean.startsWith("jxa_at_")) return false;
  if (!targetDb || typeof targetDb.revokeExtensionDeviceByAccessHash !== "function") return false;
  return Boolean(await targetDb.revokeExtensionDeviceByAccessHash(digest(clean)));
}

function createDeviceSessions(db) {
  return {
    async issue({ user, installationId, origin, googleSessionId, googleIssuedAt }) {
      if (!UUID.test(installationId || "") || !UUID.test(googleSessionId || "") ||
          !Number.isSafeInteger(googleIssuedAt) || googleIssuedAt <= 0) return null;
      const tokens = credentials();
      const session = await db.issueExtensionDeviceSession({
        id: randomUUID(), accountId: user.id, installationId, origin, googleSessionId,
        issuedAt: googleIssuedAt,
        accessHash: digest(tokens.accessToken), renewalHash: digest(tokens.renewalToken)
      });
      if (!session) return null;
      return { ...tokens, accountId: user.id, email: user.email, accessExpiresAt: session.accessExpiresAt };
    },
    async authenticate(token, origin) {
      if (!ACCESS.test(token)) return null;
      return db.authenticateExtensionDevice(digest(token), origin);
    },
    async renew({ renewalToken, installationId, origin }) {
      if (!RENEWAL.test(renewalToken || "") || !UUID.test(installationId || "")) return null;
      const tokens = credentials();
      const session = await db.rotateExtensionDeviceSession({
        currentHash: digest(renewalToken), installationId, origin,
        accessHash: digest(tokens.accessToken), renewalHash: digest(tokens.renewalToken)
      });
      if (!session) return null;
      return { ...tokens, ...session };
    },
    async revoke({ renewalToken, installationId, origin }) {
      if (!RENEWAL.test(renewalToken || "") || !UUID.test(installationId || "")) return;
      await db.revokeExtensionDeviceSession(digest(renewalToken), installationId, origin);
    },
    async revokeAccessToken(token) {
      return revokeAccessTokenWithDb(db, token);
    }
  };
}

async function revokeAccessToken(token, customDb = null) {
  const targetDb = customDb || require("./db");
  return revokeAccessTokenWithDb(targetDb, token);
}

module.exports = { createDeviceSessions, revokeAccessToken };
