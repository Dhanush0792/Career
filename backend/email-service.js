/**
 * JobXApply Lightweight Transactional Email Service
 *
 * Uses Resend REST API via native fetch when RESEND_API_KEY is configured.
 * Operates in safe no-op/audit mode when unconfigured, and never throws or
 * reverses commercial transactions if email delivery fails.
 */

const sentIdempotencyKeys = new Set();
const recentEmailAttempts = [];
let _attemptRecorder = null;

function setAttemptRecorder(fn) {
  _attemptRecorder = typeof fn === "function" ? fn : null;
}

function maskEmailAddress(email) {
  if (!email || typeof email !== "string" || !email.includes("@")) return "invalid";
  const [u, d] = email.split("@");
  const mu = u.length > 2 ? u[0] + "***" + u[u.length - 1] : u[0] + "***";
  return `${mu}@${d}`;
}

function logAttempt(entry) {
  const rec = {
    id: `eml_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    recipientMasked: maskEmailAddress(entry.to),
    template: entry.template || "generic",
    status: entry.status || "unknown",
    provider: entry.provider || "disabled",
    idempotencyKey: entry.idempotencyKey || null,
    errorMessage: entry.errorMessage ? String(entry.errorMessage).slice(0, 240) : null,
    createdAt: Date.now()
  };
  recentEmailAttempts.unshift(rec);
  if (recentEmailAttempts.length > 100) recentEmailAttempts.length = 100;
  if (_attemptRecorder) {
    Promise.resolve(_attemptRecorder(rec)).catch(() => {});
  }
  return rec;
}

function getRecentAttempts(limit = 50) {
  return recentEmailAttempts.slice(0, limit);
}

function isConfigured() {
  return Boolean(process.env.RESEND_API_KEY?.trim() &&
    (process.env.NODE_ENV !== "production" || process.env.EMAIL_FROM?.trim()));
}

function getConfigStatus() {
  return {
    configured: isConfigured(),
    provider: isConfigured() ? "resend" : "disabled",
    fromConfigured: Boolean(process.env.EMAIL_FROM),
    supportEmail: process.env.SUPPORT_EMAIL || "missionhousehq@gmail.com"
  };
}

function sanitizeHeaderValue(val, maxLen = 200) {
  return String(val || "").replace(/[\r\n\x00-\x1f\x7f]+/g, " ").trim().slice(0, maxLen);
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function sendEmail({ to, subject, html, text, idempotencyKey = null, template = "generic", fetchImpl = null }) {
  if (process.env.NODE_ENV === "production") fetchImpl = null;
  if (idempotencyKey && sentIdempotencyKeys.has(idempotencyKey)) {
    return { ok: true, skipped: true, reason: "duplicate_idempotency_key" };
  }
  const cleanTo = typeof to === "string" ? to.trim() : "";
  const cleanSubject = sanitizeHeaderValue(subject, 200);
  if (!cleanTo || /[\r\n\x00-\x1f\x7f]/.test(cleanTo) || !cleanTo.includes("@")) {
    logAttempt({ to: cleanTo, template, status: "rejected", provider: isConfigured() ? "resend" : "disabled", idempotencyKey, errorMessage: "invalid_recipient" });
    return { ok: false, skipped: true, reason: "invalid_recipient" };
  }

  if (!isConfigured() && !fetchImpl) {
    logAttempt({ to: cleanTo, template, status: "disabled", provider: "disabled", idempotencyKey, errorMessage: "email_service_unconfigured" });
    return { ok: false, skipped: true, disabled: true, reason: "email_service_unconfigured", provider: "disabled", to: cleanTo, subject: cleanSubject };
  }

  const from = sanitizeHeaderValue(process.env.EMAIL_FROM || "JobXApply (MissionHouse) <noreply@jobxapply.netlify.app>", 255);
  const doFetch = fetchImpl || globalThis.fetch;
  if (typeof doFetch !== "function") {
    logAttempt({ to, template, status: "failed", provider: "resend", idempotencyKey, errorMessage: "fetch unavailable" });
    return { ok: false, error: "fetch unavailable" };
  }

  const headers = {
    "Authorization": `Bearer ${process.env.RESEND_API_KEY || "mock"}`,
    "Content-Type": "application/json"
  };
  if (idempotencyKey) {
    headers["Idempotency-Key"] = sanitizeHeaderValue(idempotencyKey, 128);
  }

  try {
    const res = await doFetch("https://api.resend.com/emails", {
      method: "POST",
      headers,
      body: JSON.stringify({ from, to: [cleanTo], subject: cleanSubject, html, text }),
      signal: AbortSignal.timeout(8000),
      redirect: "error"
    });
    if (!res.ok) {
      await res.body?.cancel().catch(() => {});
      console.warn(JSON.stringify({ event: "transactional_email_rejected", status: res.status }));
      logAttempt({ to, template, status: "failed", provider: "resend", idempotencyKey, errorMessage: `HTTP ${res.status}` });
      return { ok: false, status: res.status };
    }
    const data = await res.json();
    if (typeof data.id !== "string" || !data.id) {
      logAttempt({ to, template, status: "unknown", provider: "resend", idempotencyKey });
      return { ok: false, error: "delivery_unconfirmed" };
    }
    if (idempotencyKey) {
      sentIdempotencyKeys.add(idempotencyKey);
      if (sentIdempotencyKeys.size > 10000) sentIdempotencyKeys.delete(sentIdempotencyKeys.values().next().value);
    }
    logAttempt({ to, template, status: "sent", provider: "resend", idempotencyKey });
    return { ok: true, id: data.id || null, provider: "resend" };
  } catch {
    console.warn(JSON.stringify({ event: "transactional_email_transport_failure" }));
    logAttempt({ to, template, status: "unknown", provider: "resend", idempotencyKey, errorMessage: "delivery_unconfirmed" });
    return { ok: false, error: "delivery_unconfirmed" };
  }
}

async function sendProActivationReceipt({ to, receiptNumber, amountInr = 199, expiresAt, paymentId }) {
  const expiryStr = expiresAt ? new Date(expiresAt).toUTCString() : "30 days from activation";
  const subject = sanitizeHeaderValue(`JobXApply Pro Pass Activated — Receipt ${receiptNumber || ""}`, 200);
  const html = `
    <div style="font-family:Inter,Arial,sans-serif;background:#0B1020;color:#f4f7ff;padding:24px;border-radius:12px;">
      <h2 style="color:#2FDDC4;margin:0 0 12px;">JobXApply Pro Pass Activated</h2>
      <p style="font-size:13px;color:#cbd5e1;margin:0 0 12px;">JobXApply (MissionHouse) &bull; Independently operated in India &bull; <a href="https://jobxapply.netlify.app" style="color:#2FDDC4;">https://jobxapply.netlify.app</a></p>
      <p>Your one-time 30-day Pro Pass (₹199 for 30 days) is now active with no automatic renewal.</p>
      <ul>
        <li><strong>Receipt:</strong> ${escapeHtml(receiptNumber || "N/A")}</li>
        <li><strong>Payment ID:</strong> ${escapeHtml(paymentId || "N/A")}</li>
        <li><strong>Amount:</strong> INR ${escapeHtml(amountInr)}</li>
        <li><strong>Valid Until:</strong> ${escapeHtml(expiryStr)}</li>
      </ul>
      <p style="font-size:12px;color:#9aa4c4;">Need help? Email MissionHouse Support at <a href="mailto:missionhousehq@gmail.com" style="color:#2FDDC4;">missionhousehq@gmail.com</a> (Monday–Saturday, 10 AM–6 PM IST; complaints acknowledged within 48 hours).</p>
    </div>`;
  const text = `JobXApply (MissionHouse) Pro Pass Activated\nWebsite: https://jobxapply.netlify.app\nReceipt: ${receiptNumber || "N/A"}\nPayment ID: ${paymentId || "N/A"}\nAmount: INR ${amountInr} (30 days, no automatic renewal)\nValid Until: ${expiryStr}\nSupport: missionhousehq@gmail.com (Monday-Saturday, 10 AM-6 PM IST; complaints acknowledged within 48 hours)`;
  return sendEmail({
    to,
    subject,
    html,
    text,
    idempotencyKey: paymentId ? `rcpt_${paymentId}` : null
  });
}

async function sendSupportNotification({ category, subject, message, reporterEmail, referenceId }) {
  const supportTo = process.env.SUPPORT_EMAIL || "missionhousehq@gmail.com";
  const safeSubject = sanitizeHeaderValue(`[JobXApply Support] ${String(category || "general").toUpperCase()}: ${String(subject || "New submission").slice(0, 100)}`, 200);
  const safeReporter = sanitizeHeaderValue(reporterEmail || "anonymous", 255) || "anonymous";
  const html = `
    <div style="font-family:Inter,Arial,sans-serif;padding:16px;">
      <h3>New ${escapeHtml(category)} Submission</h3>
      <p><strong>Reference:</strong> ${escapeHtml(referenceId || "N/A")}</p>
      <p><strong>From:</strong> ${escapeHtml(safeReporter)}</p>
      <p><strong>Message:</strong></p>
      <pre style="white-space:pre-wrap;background:#f5f5f5;padding:12px;border-radius:6px;">${escapeHtml(message)}</pre>
    </div>`;
  const text = `Reference: ${referenceId || "N/A"}\nFrom: ${safeReporter}\n\n${String(message || "").slice(0, 2000)}`;
  return sendEmail({
    to: supportTo,
    subject: safeSubject,
    html,
    text,
    idempotencyKey: referenceId ? `sup_${referenceId}` : null
  });
}

module.exports = {
  isConfigured,
  getConfigStatus,
  setAttemptRecorder,
  getRecentAttempts,
  sendEmail,
  sendProActivationReceipt,
  sendSupportNotification
};
