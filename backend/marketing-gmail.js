const MAILBOX = "missionhousehq@gmail.com";
const SEND_SCOPE = "https://www.googleapis.com/auth/gmail.send";

// RFC 2047 encoded words wrap between code points and stay under 75 characters.
function encodeSubject(subject) {
  const words = [];
  let part = "";
  for (const char of subject) {
    if (Buffer.byteLength(part + char) > 36) {
      words.push(part);
      part = "";
    }
    part += char;
  }
  if (part) words.push(part);
  return words.map(word => "=?UTF-8?B?" + Buffer.from(word).toString("base64") + "?=").join("\r\n ");
}

function rawMessage({ id, email, subject, text, unsubscribe }) {
  if (!/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(email) ||
      typeof subject !== "string" || !subject.trim() || /[\r\n]/.test(subject) ||
      !/^[0-9a-f-]{36}$/.test(id) || !/^https:\/\/[^\s<>]+$/.test(unsubscribe)) return null;
  const encoded = Buffer.from(text, "utf8").toString("base64").match(/.{1,76}/g) || [];
  return Buffer.from([
    'From: "JobXApply (MissionHouse)" <' + MAILBOX + ">",
    "To: " + email,
    "Date: " + new Date().toUTCString().replace("GMT", "+0000"),
    "Subject: " + encodeSubject(subject),
    "Message-ID: <jobxapply-" + id + "@gmail.com>",
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "List-Unsubscribe: <" + unsubscribe + ">",
    "List-Unsubscribe-Post: List-Unsubscribe=One-Click",
    "",
    ...encoded, ""
  ].join("\r\n")).toString("base64url");
}

function buildGmailProvider(env, fetchImpl) {
  if (![env.MARKETING_GMAIL_CLIENT_ID, env.MARKETING_GMAIL_CLIENT_SECRET,
    env.MARKETING_GMAIL_REFRESH_TOKEN].every(value => typeof value === "string" && value.trim())) return null;
  let cached;
  let refreshing;
  async function refresh() {
    try {
      const response = await fetchImpl("https://oauth2.googleapis.com/token", {
        method: "POST", redirect: "error", signal: AbortSignal.timeout(10000),
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: env.MARKETING_GMAIL_CLIENT_ID,
          client_secret: env.MARKETING_GMAIL_CLIENT_SECRET,
          refresh_token: env.MARKETING_GMAIL_REFRESH_TOKEN,
          grant_type: "refresh_token"
        }).toString()
      });
      // No message was submitted when OAuth fails, so temporary failures can be retried safely.
      if (!response.ok) return { status: response.status === 429 || response.status >= 500 ? "retry" : "failed" };
      const data = await response.json();
      if (!data.access_token || data.token_type?.toLowerCase() !== "bearer" ||
          !String(data.scope || "").split(/\s+/).includes(SEND_SCOPE) ||
          !Number.isFinite(data.expires_in) || data.expires_in <= 0) return { status: "failed" };
      cached = { token: data.access_token, until: Date.now() + data.expires_in * 1000 - 60000 };
      return cached;
    } catch {
      return { status: "retry" };
    }
  }
  async function access() {
    if (cached?.until > Date.now()) return cached;
    if (!refreshing) refreshing = refresh().finally(() => { refreshing = null; });
    return refreshing;
  }
  return {
    name: "gmail",
    async send(message) {
      const raw = rawMessage(message);
      if (!raw) return { status: "failed" };
      const credential = await access();
      if (!credential.token) return credential;
      try {
        const response = await fetchImpl(
          "https://gmail.googleapis.com/gmail/v1/users/" + encodeURIComponent(MAILBOX) + "/messages/send", {
            method: "POST", redirect: "error", signal: AbortSignal.timeout(12000),
            headers: { Authorization: "Bearer " + credential.token, "Content-Type": "application/json" },
            body: JSON.stringify({ raw })
          });
        if (response.status === 401) cached = null;
        if ([400, 401, 403, 404].includes(response.status)) return { status: "failed" };
        // Gmail has no send idempotency key. Never replay a send with an ambiguous result.
        if (!response.ok) return { status: "unknown" };
        const data = await response.json();
        return typeof data.id === "string" && /^[a-z0-9_-]{1,120}$/i.test(data.id)
          ? { status: "accepted", providerId: "gmail:" + data.id }
          : { status: "unknown" };
      } catch {
        return { status: "unknown" };
      }
    }
  };
}

module.exports = { buildGmailProvider };

