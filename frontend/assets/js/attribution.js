// assets/js/attribution.js — Privacy-respecting first-touch UTM & referrer domain capture
(function (global) {
  "use strict";

  const STORAGE_KEY = "jxa_first_touch_attr";
  const INTERNAL_OR_AUTH_HOSTS = [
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

  function isPrivacySignalActive() {
    try {
      if (navigator.doNotTrack === "1" || navigator.doNotTrack === "yes" || global.doNotTrack === "1") return true;
      if (navigator.globalPrivacyControl === true) return true;
      if (localStorage.getItem("jxa_analytics_opt_out") !== "0") return true;
    } catch (_) {}
    return false;
  }

  function sanitizeVal(v, maxLen) {
    if (!v) return null;
    const s = String(v).trim().replace(/[\u0000-\u001F\u007F<>`"'\\]/g, "").trim();
    return s ? s.slice(0, maxLen) : null;
  }

  function extractExternalReferrerDomain(ref) {
    if (!ref || typeof ref !== "string") return null;
    try {
      const u = new URL(ref);
      if (u.protocol !== "http:" && u.protocol !== "https:") return null;
      const host = String(u.hostname || "").toLowerCase().replace(/\.+$/, "");
      if (!host || !/^[a-z0-9.-]+$/.test(host)) return null;
      if (INTERNAL_OR_AUTH_HOSTS.some(d => host === d || host.endsWith("." + d))) return null;
      return host;
    } catch (_) {
      return null;
    }
  }

  function captureFirstTouchAttribution() {
    if (isPrivacySignalActive()) return null;
    try {
      const existingRaw = localStorage.getItem(STORAGE_KEY);
      if (existingRaw) {
        const parsed = JSON.parse(existingRaw);
        if (parsed && (parsed.utmSource || parsed.referrerDomain)) return parsed;
      }
      const params = new URLSearchParams(global.location ? global.location.search : "");
      const utmSource = sanitizeVal(params.get("utm_source"), 64);
      const utmMedium = sanitizeVal(params.get("utm_medium"), 64);
      const utmCampaign = sanitizeVal(params.get("utm_campaign"), 100);
      const utmContent = sanitizeVal(params.get("utm_content"), 100);
      const utmTerm = sanitizeVal(params.get("utm_term"), 80);
      const referrerDomain = extractExternalReferrerDomain(typeof document !== "undefined" ? document.referrer : "");

      if (!utmSource && !utmMedium && !utmCampaign && !utmContent && !referrerDomain) {
        return null;
      }
      const record = {
        utmSource,
        utmMedium,
        utmCampaign,
        utmContent,
        referrerDomain,
        capturedAt: Date.now()
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(record));
      return record;
    } catch (_) {
      return null;
    }
  }

  function getCapturedAcquisitionAttribution() {
    if (isPrivacySignalActive()) return null;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  function clearCapturedAcquisitionAttribution() {
    try { localStorage.removeItem(STORAGE_KEY); } catch (_) {}
  }

  global.captureFirstTouchAttribution = captureFirstTouchAttribution;
  global.getCapturedAcquisitionAttribution = getCapturedAcquisitionAttribution;
  global.clearCapturedAcquisitionAttribution = clearCapturedAcquisitionAttribution;

  captureFirstTouchAttribution();
})(typeof window !== "undefined" ? window : globalThis);
