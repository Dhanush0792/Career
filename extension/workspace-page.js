import { getPortalRule } from "./shared.js";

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

function jobPostingText(markup) {
  const entities = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’", ndash: "–", mdash: "—" };
  const decode = input => input.replace(/&(#(?:x[0-9a-f]+|\d+)|[a-z]+);/gi, (token, value) => {
    if (value[0] !== "#") return entities[value.toLowerCase()] ?? token;
    const code = /^#x/i.test(value) ? parseInt(value.slice(2), 16) : Number(value.slice(1));
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : token;
  });
  return decode(decode(String(markup || "").slice(0, 200000))
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<\/?(?:p|div|li|h[1-6]|br|ul|ol)\b[^>]*>/gi, "\n")
    .replace(/<[^>]*>/g, "")).trim().slice(0, 16000);
}

export async function fetchGreenhousePosting(url) {
  const page = new URL(url);
  if (!/^https:$/.test(page.protocol) || !/^(?:boards|job-boards)(?:\.eu)?\.greenhouse\.io$/.test(page.hostname)) return null;
  const match = page.pathname.match(/^\/([a-z0-9_-]+)\/jobs\/(\d+)(?:\/application)?\/?$/i);
  if (!match) return null;
  const api = page.hostname.includes(".eu.") ? "boards-api.eu.greenhouse.io" : "boards-api.greenhouse.io";
  const response = await fetch(`https://${api}/v1/boards/${match[1]}/jobs/${match[2]}`, {
    credentials: "omit", redirect: "error", signal: AbortSignal.timeout(4500)
  });
  if (!response.ok) return null;
  const posting = await response.json();
  if (String(posting.id) !== match[2]) return null;
  return {
    description: jobPostingText(posting.content), title: typeof posting.title === "string" ? posting.title.trim() : "",
    company: typeof posting.company_name === "string" ? posting.company_name.trim() : "",
    location: typeof posting.location?.name === "string" ? posting.location.name.trim() : ""
  };
}

export async function inspectPage(tab = null) {
  tab ||= await getActiveTab();
  const url = tab?.url || "";
  const rule = getPortalRule(url);
  const result = { tabId: tab?.id, url, rule, title: "", company: "", location: "", description: "", form: false, connected: false };
  if (tab?.id == null || !/^https?:\/\//i.test(url) || new URL(url).origin === WEBSITE) return result;

  const query = type => chrome.tabs.sendMessage(tab.id, { type }, { frameId: 0 }).catch(() => null);
  const [jd, form] = await Promise.all([query("jobxapply:extractJD"), query("jobxapply:getFieldStats")]);
  const onPage = jd?.ok && jd.url === url &&
    (looksLikeJobDescription(jd.description) || (jd.hasStructuredJsonLd && jd.description?.trim().length >= 45));
  const posting = !onPage && rule.portal === "Greenhouse" ? await fetchGreenhousePosting(url).catch(() => null) : null;
  const job = onPage ? jd : (posting?.description?.length >= 45 ? posting : null);
  return {
    ...result,
    connected: Boolean(form?.ok),
    title: job?.title || "",
    company: job?.company || "",
    location: job?.location || "",
    description: job?.description || "",
    form: Boolean(form?.applicationLikely)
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
  const review = result.results?.filter(item => ["manual-review", "missing-profile-information", "ambiguous-mapping", "no-matching-option", "validation-failed", "salary-review", "portal-reset", "document-required"].includes(item.status)).length || 0;
  return `${filled} ${filled === 1 ? "field" : "fields"} filled and retained.${review ? ` ${review} flagged for review.` : ""} Review the form before submitting.`;
}

export async function autofillPage(page, profile, onStage = () => {}) {
  if (!page?.form || !hasProfile(profile)) throw new Error("Open an application form and connect a career profile first.");
  onStage("Starting application preparation");
  return chrome.runtime.sendMessage({ type: "jobxapply:prepareApplication", tabId: page.tabId, expectedUrl: page.url });
}
