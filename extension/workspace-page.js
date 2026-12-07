import { buildAutofillPayload, getPortalRule, PORTAL_MAPS } from "./shared.js";

export const WEBSITE = "https://jobxapply.netlify.app";
export const portalLabel = rule => rule?.portal?.toLowerCase() === "unknown" ? "" : rule?.portal || "";

export async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

export function hasProfile(profile) {
  return Boolean(profile?.fullName || profile?.firstName || profile?.email || profile?.phone);
}

export function looksLikeJobDescription(text = "") {
  return text.trim().length >= 45 &&
    /\b(requirements?|qualifications?|experience|skills)\b/i.test(text) &&
    /\b(job description|about the role|responsibilities|we are hiring|you will|duties|what you.ll do)\b/i.test(text);
}

export async function inspectPage(tab = null) {
  tab ||= await getActiveTab();
  const url = tab?.url || "";
  const rule = getPortalRule(url);
  const result = { tabId: tab?.id, url, rule, title: "", company: "", location: "", description: "", form: false, connected: false };
  if (tab?.id == null || !/^https?:\/\//i.test(url) || new URL(url).origin === WEBSITE) return result;

  const query = type => chrome.tabs.sendMessage(tab.id, { type }, { frameId: 0 }).catch(() => null);
  const [jd, form] = await Promise.all([query("jobxapply:extractJD"), query("jobxapply:getFieldStats")]);
  const job = jd?.ok && jd.url === url && (jd.hasStructuredJsonLd || looksLikeJobDescription(jd.description));
  return {
    ...result,
    connected: Boolean(form?.ok),
    title: job ? jd.title : "",
    company: job ? jd.company : "",
    location: job ? jd.location : "",
    description: job ? jd.description : "",
    form: Boolean(form?.applicationLikely || (job && form?.count))
  };
}

export function pageStatus(page) {
  if (page.form) return "Application fields detected";
  if (page.title || page.description) return "Job listing · open its application form to autofill";
  if (page.connected) return "Open a job listing or application form";
  return "Page access unavailable · try an application site";
}

export function fillOutcome(result) {
  const filled = result?.filledCount || result?.filled || 0;
  if (!filled) return result?.error || "No matching fields were filled. Review the form or update your profile.";
  const review = result.results?.filter(item => ["filled-review", "empty-flagged", "suggested", "skipped"].includes(item.status)).length || 0;
  return `${filled} ${filled === 1 ? "field" : "fields"} filled.${review ? ` ${review} flagged for review.` : ""} Review the form before submitting.`;
}

function getBaseDomain(hostname) {
  const parts = hostname.replace("www.", "").split(".");
  if (parts.length > 2 && ["co", "com", "net", "org", "gov", "edu"].includes(parts.at(-2))) return parts.slice(-3).join(".");
  return parts.slice(-2).join(".");
}

export async function autofillPage(page, profile, onStage = () => {}) {
  if (!page?.form || !hasProfile(profile)) throw new Error("Open an application form and connect a career profile first.");
  const stillOnPage = async () => {
    const tab = await getActiveTab();
    return tab?.id === page.tabId && tab.url === page.url;
  };
  if (!await stillOnPage()) throw new Error("The active page changed. Refresh and try again.");

  onStage("Checking your profile", 22);
  const portal = page.rule.portal;
  const host = new URL(page.url).hostname;
  const operation = await chrome.runtime.sendMessage({ type: "jobxapply:authorizeAutofill", portal, portalHost: host });
  if (!operation?.ok) throw new Error(operation?.error || "Autofill authorization is unavailable. Try again.");

  let filled = false;
  try {
    const { jobxapplyMaps, jobxapplyCustomMaps } = await chrome.storage.local.get(["jobxapplyMaps", "jobxapplyCustomMaps"]);
    const portalMap = {
      ...(jobxapplyMaps?.maps?.[portal] || jobxapplyMaps?.[portal] || PORTAL_MAPS[portal]),
      ...jobxapplyCustomMaps?.[getBaseDomain(host)]
    };
    if (!await stillOnPage()) throw new Error("The active page changed. Refresh and try again.");
    onStage("Filling matching fields", 65);
    const result = await chrome.tabs.sendMessage(page.tabId, {
      type: "jobxapply:applyAutofill",
      profile: buildAutofillPayload(profile, Object.keys(profile).filter(key => profile[key])),
      portalMap,
      fillDocuments: false,
      expectedUrl: page.url
    }, { frameId: 0 });
    filled = Boolean(result?.filledCount || result?.filled);
    return result;
  } finally {
    await chrome.runtime.sendMessage({
      type: filled ? "jobxapply:completeAutofill" : "jobxapply:releaseAutofill",
      operationId: operation.operationId
    }).catch(() => {});
  }
}
