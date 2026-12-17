// backend/acquisition.js — Authoritative Acquisition Attribution Allowlist, Sanitizers & Referrer Classifier
"use strict";

const ATTRIBUTION_SCHEMA_VERSION = 1;

const ACQUISITION_OPTIONS = [
  { id: "reddit", label: "Reddit", category: "community" },
  { id: "linkedin", label: "LinkedIn", category: "social" },
  { id: "x", label: "X (Twitter)", category: "social" },
  { id: "google_search", label: "Google Search", category: "organic_search" },
  { id: "other_search", label: "Bing / Other search engines", category: "organic_search" },
  { id: "chatgpt", label: "ChatGPT", category: "ai_platform" },
  { id: "claude", label: "Claude", category: "ai_platform" },
  { id: "gemini", label: "Gemini", category: "ai_platform" },
  { id: "perplexity", label: "Perplexity", category: "ai_platform" },
  { id: "youtube", label: "YouTube", category: "social" },
  { id: "instagram", label: "Instagram", category: "social" },
  { id: "facebook", label: "Facebook", category: "social" },
  { id: "word_of_mouth", label: "Friends / Family", category: "referral" },
  { id: "college", label: "College / University", category: "referral" },
  { id: "edge_store", label: "Microsoft Edge Add-ons", category: "extension_store" },
  { id: "chrome_store", label: "Chrome Web Store", category: "extension_store" },
  { id: "blog", label: "Blog / Online article", category: "content" },
  { id: "other", label: "Other", category: "other" },
  { id: "unknown", label: "Cannot remember", category: "unknown" }
];

const OPTION_MAP = new Map(ACQUISITION_OPTIONS.map(o => [o.id, o]));
const ALLOWED_SOURCES = new Set(ACQUISITION_OPTIONS.map(o => o.id));
const ALLOWED_RESPONSE_STATUSES = new Set(["answered", "skipped", "unanswered"]);

const CATEGORY_LABELS = {
  ai_platform: "AI Platforms",
  organic_search: "Organic Search",
  social: "Social Media",
  community: "Communities",
  referral: "Referrals & Campus",
  extension_store: "Extension Stores",
  content: "Blogs & Articles",
  other: "Other",
  unknown: "Unknown / Historical"
};

// Hostnames that must NEVER be classified as external acquisition referrals
const INTERNAL_OR_AUTH_DOMAINS = [
  "jobxapply.app",
  "jobxapply.com",
  "jobxapply.netlify.app",
  "jobxapply-backend.onrender.com",
  "localhost",
  "127.0.0.1",
  "accounts.google.com",
  "oauth2.googleapis.com",
  "supabase.co",
  "supabase.in",
  "mail.google.com",
  "docs.google.com",
  "drive.google.com"
];

const REFERRER_DOMAIN_RULES = [
  { source: "gemini", domains: ["gemini.google.com", "bard.google.com"] },
  { source: "chrome_store", domains: ["chromewebstore.google.com", "chrome.google.com"] },
  { source: "edge_store", domains: ["microsoftedge.microsoft.com"] },
  { source: "chatgpt", domains: ["chatgpt.com", "chat.openai.com"] },
  { source: "claude", domains: ["claude.ai"] },
  { source: "perplexity", domains: ["perplexity.ai"] },
  { source: "reddit", domains: ["reddit.com", "redd.it"] },
  { source: "linkedin", domains: ["linkedin.com", "lnkd.in"] },
  { source: "x", domains: ["x.com", "twitter.com", "t.co"] },
  { source: "youtube", domains: ["youtube.com", "youtu.be"] },
  { source: "instagram", domains: ["instagram.com", "l.instagram.com"] },
  { source: "facebook", domains: ["facebook.com", "l.facebook.com", "fb.com"] },
  { source: "other_search", domains: ["bing.com", "duckduckgo.com", "search.yahoo.com", "search.brave.com", "ecosia.org"] },
  {
    source: "google_search",
    domains: ["google.com", "google.co.in", "google.co.uk", "google.ca", "google.de", "google.fr", "google.com.au"]
  }
];

const UTM_SOURCE_ALIASES = {
  reddit: "reddit",
  linkedin: "linkedin",
  lnkd: "linkedin",
  x: "x",
  twitter: "x",
  google: "google_search",
  google_search: "google_search",
  bing: "other_search",
  duckduckgo: "other_search",
  yahoo: "other_search",
  other_search: "other_search",
  chatgpt: "chatgpt",
  openai: "chatgpt",
  claude: "claude",
  anthropic: "claude",
  gemini: "gemini",
  perplexity: "perplexity",
  youtube: "youtube",
  yt: "youtube",
  instagram: "instagram",
  ig: "instagram",
  facebook: "facebook",
  fb: "facebook",
  word_of_mouth: "word_of_mouth",
  referral: "word_of_mouth",
  friend: "word_of_mouth",
  college: "college",
  university: "college",
  campus: "college",
  edge: "edge_store",
  edge_store: "edge_store",
  microsoft_edge: "edge_store",
  chrome: "chrome_store",
  chrome_store: "chrome_store",
  blog: "blog",
  article: "blog",
  newsletter: "blog",
  other: "other"
};

function matchesDomain(host, domain) {
  return host === domain || host.endsWith("." + domain);
}

function sanitizeUtmValue(val, maxLen = 80) {
  if (val === null || val === undefined) return null;
  let s = String(val).trim();
  if (!s) return null;
  // Strip control characters and dangerous HTML/script characters
  s = s.replace(/[\u0000-\u001F\u007F<>`"'\\]/g, "").trim();
  if (!s) return null;
  return s.slice(0, maxLen);
}

function sanitizeSourceDetails(val) {
  if (val === null || val === undefined) return null;
  let s = String(val)
    .replace(/<[^>]*>/g, "")
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!s) return null;
  return s.slice(0, 150);
}

function normalizeReferrerDomain(rawReferrer) {
  if (!rawReferrer || typeof rawReferrer !== "string") return null;
  const trimmed = rawReferrer.trim();
  if (!trimmed || trimmed.length > 512) return null;
  let hostname = "";
  try {
    const candidate = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)
      ? new URL(trimmed)
      : new URL("https://" + trimmed.replace(/^\/+/, ""));
    if (candidate.protocol !== "http:" && candidate.protocol !== "https:") return null;
    hostname = String(candidate.hostname || "").toLowerCase().replace(/\.+$/, "");
  } catch (_) {
    return null;
  }
  if (!hostname || hostname.length > 253 || !/^[a-z0-9.-]+$/.test(hostname)) return null;
  if (INTERNAL_OR_AUTH_DOMAINS.some(d => matchesDomain(hostname, d))) {
    return null;
  }
  return hostname;
}

function classifyObservedAttribution(input = {}) {
  const utmSource = sanitizeUtmValue(input.utmSource ?? input.utm_source, 64);
  const utmMedium = sanitizeUtmValue(input.utmMedium ?? input.utm_medium, 64);
  const utmCampaign = sanitizeUtmValue(input.utmCampaign ?? input.utm_campaign, 100);
  const utmContent = sanitizeUtmValue(input.utmContent ?? input.utm_content, 100);
  const referrerDomain = normalizeReferrerDomain(input.referrerDomain ?? input.referrer_domain ?? input.referrer);

  let observedSource = null;

  if (utmSource) {
    const key = utmSource.toLowerCase().replace(/[\s-]+/g, "_");
    if (Object.prototype.hasOwnProperty.call(UTM_SOURCE_ALIASES, key)) {
      observedSource = UTM_SOURCE_ALIASES[key];
    } else if (ALLOWED_SOURCES.has(key)) {
      observedSource = key;
    } else {
      observedSource = "other";
    }
  } else if (referrerDomain) {
    for (const rule of REFERRER_DOMAIN_RULES) {
      if (rule.domains.some(d => matchesDomain(referrerDomain, d))) {
        observedSource = rule.source;
        break;
      }
    }
    if (!observedSource) {
      observedSource = "blog";
    }
  }

  if (!observedSource && utmMedium) {
    const med = utmMedium.toLowerCase().replace(/[\s-]+/g, "_");
    if (med === "cpc" || med === "ppc" || med === "paid_search" || med === "paid" || med === "paid_social") {
      observedSource = "other";
    }
  }

  return {
    observedSource,
    utmSource,
    utmMedium,
    utmCampaign,
    utmContent,
    referrerDomain
  };
}

function getSourceMeta(sourceId) {
  const key = String(sourceId || "unknown").toLowerCase();
  const found = OPTION_MAP.get(key);
  if (found) return found;
  return { id: "unknown", label: "Unknown / Historical", category: "unknown" };
}

module.exports = {
  ATTRIBUTION_SCHEMA_VERSION,
  ACQUISITION_OPTIONS,
  ALLOWED_SOURCES,
  ALLOWED_RESPONSE_STATUSES,
  CATEGORY_LABELS,
  sanitizeUtmValue,
  sanitizeSourceDetails,
  normalizeReferrerDomain,
  classifyObservedAttribution,
  getSourceMeta
};
