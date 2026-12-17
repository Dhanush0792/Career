const { readFileSync } = require("node:fs");
const { X509Certificate } = require("node:crypto");
const { isIP } = require("node:net");
const { validatePaymentEnv } = require("./plan-catalog");
const { buildProvider } = require("./marketing-delivery");

const splitList = value => (value || "").split(",").map(entry => entry.trim()).filter(Boolean);
const extensionIdPattern = /^[a-p]{32}$/;

function isHttpsOrigin(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.origin === value &&
      url.hostname !== "localhost" && !url.hostname.endsWith(".localhost") &&
      url.hostname.includes(".") && !isIP(url.hostname);
  } catch {
    return false;
  }
}

function validateProductionConfig(env) {
  const errors = [];
  const required = ["DATABASE_URL", "JWT_SECRET", "SUPABASE_JWT_SECRET", "ALLOWED_EXTENSION_IDS"];
  for (const name of required) if (!env[name]?.trim()) errors.push(name + " is required");
  for (const name of ["JWT_SECRET", "SUPABASE_JWT_SECRET"]) {
    if (env[name] && (env[name].length < 32 || env[name].trim() !== env[name])) {
      errors.push(name + " must be at least 32 characters without surrounding whitespace");
    }
  }
  if (env.PORT && (!/^\d+$/.test(env.PORT) || +env.PORT < 1 || +env.PORT > 65535)) {
    errors.push("PORT must be an integer from 1 to 65535");
  }
  if (env.DATABASE_URL) {
    try {
      const url = new URL(env.DATABASE_URL);
      if (!["postgres:", "postgresql:"].includes(url.protocol) || !url.hostname || !url.username ||
          url.pathname.length < 2 || url.hash || [...url.searchParams.keys()].some(key => /^(ssl|host|socket)/i.test(key))) {
        throw new Error();
      }
    } catch {
      errors.push("DATABASE_URL must identify a PostgreSQL server and database without URL-level TLS or host overrides");
    }
  }
  if (["DB_SSL_REJECT_UNAUTHORIZED", "NODE_TLS_REJECT_UNAUTHORIZED"].some(name =>
    /^(false|0)$/i.test(env[name]?.trim() || ""))) errors.push("TLS certificate verification must remain enabled");
  if (env.DB_SSL_CA_CERT || env.PGSSLROOTCERT) {
    try {
      const pem = env.DB_SSL_CA_CERT?.replace(/\\n/g, "\n") || readFileSync(env.PGSSLROOTCERT, "utf8");
      new X509Certificate(pem);
    } catch {
      errors.push("DB_SSL_CA_CERT or PGSSLROOTCERT must provide a readable PEM certificate");
    }
  }
  if (env.SUPABASE_URL && !isHttpsOrigin(env.SUPABASE_URL)) errors.push("SUPABASE_URL must be a canonical HTTPS origin");
  if (splitList(env.ALLOWED_ORIGINS).some(origin => !isHttpsOrigin(origin))) errors.push("ALLOWED_ORIGINS requires exact HTTPS origins");
  const ids = splitList(env.ALLOWED_EXTENSION_IDS);
  if (ids.some(id => !extensionIdPattern.test(id)) || (env.ALLOWED_EXTENSION_IDS && !ids.length)) {
    errors.push("ALLOWED_EXTENSION_IDS must contain 32-letter Chromium IDs");
  }
  for (const name of ["ALLOW_LOCALHOST_CORS", "SEED_DEFAULT_USERS", "ENABLE_ADMIN_IMPERSONATION"]) {
    if (/^(true|1)$/i.test(env[name]?.trim() || "")) errors.push(name + " is development-only");
  }
  if (env.INITIAL_SETUP_TOKEN) errors.push("INITIAL_SETUP_TOKEN is development-only");

  const payment = validatePaymentEnv(env);
  const configuredPayment = ["RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET", "RAZORPAY_WEBHOOK_SECRET"].some(name => env[name]);
  if (configuredPayment && (!payment.configured || !payment.webhookConfigured ||
      ["RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET", "RAZORPAY_WEBHOOK_SECRET"].some(name => env[name]?.trim() !== env[name]))) {
    errors.push("Razorpay requires a matching-mode key pair and webhook secret");
  }
  if (payment.publicCheckoutEnabled && payment.environment !== "live") errors.push("Public checkout requires live Razorpay credentials");
  if (splitList(env.LIVE_CHECKOUT_EMAILS).length && payment.environment !== "live") errors.push("LIVE_CHECKOUT_EMAILS requires live Razorpay credentials");
  if (env.RESEND_API_KEY && !env.EMAIL_FROM?.trim()) errors.push("Transactional Resend requires EMAIL_FROM");
  if (env.MARKETING_LIVE_ENABLED === "1" && (!buildProvider(env) ||
      !isHttpsOrigin(env.MARKETING_PUBLIC_API_ORIGIN) ||
      (env.MARKETING_DRY_RUN_WORKER !== "1" && (env.MARKETING_SCHEDULER_SECRET || "").length < 32))) {
    errors.push("Live marketing requires a configured provider, an HTTPS origin and a worker");
  }
  return errors;
}

module.exports = { validateProductionConfig, splitList, extensionIdPattern };
