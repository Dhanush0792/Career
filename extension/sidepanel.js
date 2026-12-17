import { PROFILE_KEYS, profileStorageLock, profileEditMarker, sameProfile, trackerStorageLock } from "./profile-sync-storage.js";
import { waitForAccountWorkspace } from "./account-workspace.js";
import { assessProfileMatch } from "./profile-match.js";
import { WEBSITE, autofillPage, fillOutcome, getActiveTab, hasProfile, inspectPage, pageStatus, portalLabel } from "./workspace-page.js";
import { prepareTargetedResume, downloadTargetedResume, pdfObjectUrl, attachTargetedResume, attachExistingResume } from "./targeted-resume-client.js";
import { buildCoverLetterPdf } from "./resume-pdf-builder.js";
import { uint8ToBase64 } from "./shared.js";
import JDMatcher from "./jd-matcher.js";
import CoverLetterEngine from "./cover-letter-engine.js";

await waitForAccountWorkspace();

const byId = id => document.getElementById(id);
const profileKeys = ["jobxapplyProfiles", "jobxapplyActiveProfileId", "jobxapplyProfile", "jobxapply_profile", "jobxapplyPasscode", "jobxapplyToken"];
let activeProfile = {};
let renderedProfileState;
let profileFormDirty = false;
let profileSyncSequence = 0;
let allProfiles = {};
let activeProfileId = "default";
let applications = [];
let page;
let requestId = 0;
let filling = false;
let preparing = false;
let matching = false;
let drafting = false;
let tracking = false;
let toastTimeout;
let planRequest = 0;

function showToast(message) {
  const toast = byId("spToast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => toast.classList.remove("show"), 4200);
}

function safeJobUrl(input) {
  try {
    const url = new URL(input);
    return ["https:", "http:"].includes(url.protocol) ? url.href : "";
  } catch {
    return "";
  }
}

function openView(id, focus = false) {
  for (const tab of document.querySelectorAll(".sp-nav-tab")) {
    const selected = tab.dataset.view === id;
    tab.classList.toggle("active", selected);
    tab.setAttribute("aria-selected", String(selected));
    tab.tabIndex = selected ? 0 : -1;
    const view = byId(tab.dataset.view);
    view.hidden = !selected;
    view.classList.toggle("active", selected);
    if (selected && focus) tab.focus();
  }
  document.querySelector(".sp-main").scrollTop = 0;
  if (id === "settingsView") refreshPlan().catch(() => {});
}

function setupNavigation() {
  const tabs = [...document.querySelectorAll(".sp-nav-tab")];
  tabs.forEach((tab, index) => {
    tab.addEventListener("click", () => openView(tab.dataset.view));
    tab.addEventListener("keydown", event => {
      const target = { ArrowLeft: (index + tabs.length - 1) % tabs.length, ArrowRight: (index + 1) % tabs.length, Home: 0, End: tabs.length - 1 }[event.key];
      if (target === undefined) return;
      event.preventDefault();
      openView(tabs[target].dataset.view, true);
    });
  });
}

async function loadStoredProfiles() {
  const saved = await chrome.storage.local.get([...new Set([...profileKeys, ...PROFILE_KEYS])]);
  renderedProfileState = saved;
  profileFormDirty = false;
  allProfiles = saved.jobxapplyProfiles || {};
  activeProfileId = saved.jobxapplyActiveProfileId || Object.keys(allProfiles)[0] || "default";
  const legacy = saved.jobxapply_profile?.payload || saved.jobxapply_profile;
  activeProfile = allProfiles[activeProfileId] || saved.jobxapplyProfile || legacy || {};
  if (hasProfile(activeProfile) && !allProfiles[activeProfileId]) allProfiles[activeProfileId] = activeProfile;
  byId("setPasscode").value = saved.jobxapplyPasscode || "";
  byId("spPersonaSelect").replaceChildren(...Object.entries(allProfiles).map(([id, profile]) =>
    new Option(profile?.profileName || profile?.fullName || "Career profile", id, false, id === activeProfileId)
  ));
  if (!byId("spPersonaSelect").options.length) {
    byId("spPersonaSelect").add(new Option(activeProfile.fullName || "No saved persona", activeProfileId));
  }
  byId("spPersonaSelect").disabled = byId("spPersonaSelect").options.length < 2;
  populateProfileForm();
  renderProfile();
}

function populateProfileForm() {
  const p = activeProfile || {};
  const setVal = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.value = val ?? "";
  };

  setVal("profFullName", p.fullName);
  setVal("profEmail", p.email);
  setVal("profPhone", p.phone);
  setVal("profCity", p.city || (p.address ? `${p.address}, ${p.city || ""}` : ""));
  setVal("profLinkedIn", p.linkedin || p.linkedInUrl);
  setVal("profGitHub", p.github || p.portfolioUrl);
  setVal("profTitle", p.jobTitle || p.headline);
  setVal("profExperienceYears", p.totalExperience || p.yearsOfExperience);
  setVal("profCurrentCompany", p.currentCompany);
  setVal("profNoticePeriod", p.noticePeriodDays || p.noticePeriod);
  setVal("profSummary", p.summary || p.bio);
  const skills = Array.isArray(p.skills) ? p.skills.map(item => typeof item === "string" ? item : item?.name).filter(Boolean) : p.skills;
  setVal("profSkills", Array.isArray(skills) ? skills.join(", ") : skills);
  setVal("profExpectedSalary", p.expectedFixedSalary || p.expectedSalary);
  setVal("profSalaryCurrency", p.expectedSalaryCurrency);

  ["profAuthWork", "profRequireVisa", "profVisaType", "profWillingRelocate", "profGender", "profDisability"].forEach(id => setVal(id, ""));
  if (p.workAuthStatus) {
    const el = document.getElementById("profAuthWork");
    if (el && ["Authorized", "Yes", "Not Authorized", "No"].includes(p.workAuthStatus)) {
      el.value = ["Authorized", "Yes"].includes(p.workAuthStatus) ? "Yes" : "No";
    }
  } else if (p.authorizedUs !== undefined) {
    const el = document.getElementById("profAuthWork");
    if (el) el.value = p.authorizedUs ? "Yes" : "No";
  }

  if (p.requireSponsorship !== undefined) {
    const el = document.getElementById("profRequireVisa");
    if (el && ["Yes", "No"].includes(p.requireSponsorship)) el.value = p.requireSponsorship;
  } else if (p.sponsorshipRequired !== undefined) {
    const el = document.getElementById("profRequireVisa");
    if (el) el.value = p.sponsorshipRequired ? "Yes" : "No";
  }

  if (p.visaType) setVal("profVisaType", p.visaType);
  if (p.willingToRelocate) setVal("profWillingRelocate", p.willingToRelocate);
  if (p.genderIdentity) setVal("profGender", p.genderIdentity);
  if (p.disabilityStatus) setVal("profDisability", p.disabilityStatus);
}

async function saveProfileFromForm() {
  activeProfile = { ...activeProfile };
  const getVal = (id) => document.getElementById(id)?.value?.trim() || "";

  activeProfile.fullName = getVal("profFullName");
  activeProfile.email = getVal("profEmail");
  activeProfile.phone = getVal("profPhone");
  activeProfile.city = getVal("profCity");
  activeProfile.linkedin = getVal("profLinkedIn");
  activeProfile.linkedInUrl = getVal("profLinkedIn");
  activeProfile.github = getVal("profGitHub");
  activeProfile.portfolioUrl = getVal("profGitHub");
  activeProfile.jobTitle = getVal("profTitle");
  activeProfile.headline = getVal("profTitle");
  activeProfile.totalExperience = getVal("profExperienceYears");
  activeProfile.currentCompany = getVal("profCurrentCompany");
  activeProfile.noticePeriodDays = getVal("profNoticePeriod");
  activeProfile.summary = getVal("profSummary");
  activeProfile.bio = getVal("profSummary");

  const skillsRaw = getVal("profSkills");
  activeProfile.skills = skillsRaw ? skillsRaw.split(",").map((s) => s.trim()).filter(Boolean) : [];

  const authorization = getVal("profAuthWork");
  if (authorization) {
    activeProfile.authorizedUs = authorization === "Yes";
    activeProfile.workAuthStatus = authorization === "Yes" ? "Authorized" : "Not Authorized";
    activeProfile.legallyAuthorized = authorization;
  }
  const sponsorship = getVal("profRequireVisa");
  if (sponsorship) {
    activeProfile.sponsorshipRequired = sponsorship === "Yes";
    activeProfile.requireSponsorship = sponsorship;
  }
  const optionalFields = {
    profVisaType: "visaType", profWillingRelocate: "willingToRelocate", profExpectedSalary: "expectedFixedSalary",
    profSalaryCurrency: "expectedSalaryCurrency", profGender: "genderIdentity", profDisability: "disabilityStatus"
  };
  for (const [field, key] of Object.entries(optionalFields)) {
    const value = getVal(field);
    if (value || field === "profExpectedSalary" && activeProfile.expectedFixedSalary !== undefined) activeProfile[key] = value;
  }
  if (activeProfile.expectedFixedSalary !== undefined) activeProfile.expectedSalary = activeProfile.expectedFixedSalary;
  activeProfile.updatedAt = Date.now();

  await profileStorageLock(async () => {
    const current = await chrome.storage.local.get(PROFILE_KEYS);
    if (!sameProfile(renderedProfileState, current)) throw new Error("The saved profile changed. Reopen your profile before saving.");
    await chrome.storage.local.set({
      jobxapplyProfiles: { ...current.jobxapplyProfiles, [activeProfileId]: activeProfile },
      jobxapplyProfile: activeProfile, jobxapplyActiveProfileId: activeProfileId,
      ...profileEditMarker(current, activeProfileId)
    });
  });
  await loadStoredProfiles();
  showToast("Saved to this extension.");
}

// ── Dashboard Calculations ─────────────────────────────────────────────────
function calculateCompleteness(p) {
  if (!p) return 0;
  const fields = [
    p.fullName,
    p.email,
    p.phone,
    p.city || p.address,
    p.linkedin || p.linkedInUrl,
    p.jobTitle || p.headline,
    p.summary || p.bio,
    (Array.isArray(p.skills) && p.skills.length > 0) || (typeof p.skills === "string" && p.skills.length > 0)
  ];
  const filled = fields.filter(Boolean).length;
  return Math.round((filled / fields.length) * 100);
}

function renderProfile() {
  const percent = calculateCompleteness(activeProfile);
  byId("dashReadinessPercent").textContent = hasProfile(activeProfile) ? `Profile readiness · ${percent}%` : "Connect or add a profile to start autofilling.";
  byId("dashReadinessBar").style.width = `${percent}%`;
  const snippetList = byId("dashSnippetList");
  snippetList.replaceChildren();
  const snippets = [
    ["Full name", activeProfile.fullName], ["Email", activeProfile.email], ["Phone", activeProfile.phone],
    ["LinkedIn", activeProfile.linkedin || activeProfile.linkedInUrl], ["GitHub or portfolio", activeProfile.github || activeProfile.portfolioUrl],
    ["Professional summary", activeProfile.summary || activeProfile.bio], ["Why should we hire you?", activeProfile.q_why_hire],
    ["Why do you want to work here?", activeProfile.q_why_company], ["Professional achievement", activeProfile.q_achievement],
    ["Professional challenge", activeProfile.q_challenge]
  ].filter(([, value]) => typeof value === "string" && value.trim());
  if (!snippets.length) {
    const empty = document.createElement("p");
    empty.className = "empty";
    empty.textContent = "Saved profile details and screening answers will appear here.";
    snippetList.append(empty);
  }
  for (const [label, value] of snippets) {
    const row = document.createElement("div");
    row.className = "list-row";
    const title = document.createElement("span");
    title.textContent = label;
    const button = document.createElement("button");
    button.className = "button compact";
    button.textContent = "Copy";
    button.setAttribute("aria-label", `Copy ${label}`);
    button.addEventListener("click", () => navigator.clipboard.writeText(value)
      .then(() => showToast(`Copied ${label}.`), () => showToast("Clipboard is unavailable.")));
    row.append(title, button);
    snippetList.append(row);
  }
  renderActions();
}

function renderActions() {
  const profileReady = hasProfile(activeProfile);
  const descriptionReady = Boolean(page?.description);
  byId("spConnectLink").hidden = profileReady;
  const fillButton = byId("dashFillBtn");
  fillButton.disabled = filling || !page?.form || !profileReady;
  fillButton.textContent = filling ? "Filling the form…" : byId("spCopilotReviewCard").hidden ? "Prepare application" : "Check and fill again";
  byId("spMatchResumeBtn").disabled = matching || !descriptionReady || !profileReady;
  byId("spBuildTailoredBtn").disabled = preparing || !page?.form || !profileReady;
  byId("spQuickCoverBtn").disabled = drafting || preparing || !page?.form ||
    !descriptionReady || !page?.title || !page?.company || !profileReady;
  byId("spGenerateRoleResumeBtn").disabled = preparing || !page?.tabId || !profileReady;
  byId("spBuildTailoredBtn").textContent = descriptionReady ? "Generate & attach resume" : "Use default resume";
  byId("spApplyManualJdBtn").disabled = matching;
  byId("spResTabDownloadBtn").disabled = preparing || !page?.tabId;
  byId("spPreviewPdfBtn").disabled = preparing || !page?.tabId;
  byId("spAttachExistingBtn").disabled = preparing || !page?.form || !byId("spExistingPdf").files.length;
  byId("spResTabGenCoverBtn").disabled = drafting || !descriptionReady || !page?.title || !page?.company || !profileReady;
  const hasCover = Boolean(byId("spCoverLetterOutput").value.trim());
  for (const id of ["spResTabCopyCoverBtn", "spPreviewCoverBtn", "spDownloadCoverBtn"]) byId(id).disabled = !hasCover;
  byId("spInsertCoverBtn").disabled = !hasCover || !page?.tabId;
  const url = page?.url?.split("#")[0];
  const tracked = Boolean(url && applications.some(item => item.url?.split("#")[0] === url));
  byId("spTrackerSaveStatus").textContent = tracked ? "Saved to Tracker" : "";
  byId("spTrackJobBannerBtn").hidden = tracked;
  byId("spTrackJobBannerBtn").disabled = tracking || (!page?.title && !page?.description && !page?.form);
  byId("dashLogAppBtn").disabled = byId("spTrackJobBannerBtn").disabled;
  byId("spMarkSubmittedBtn").disabled = tracking || !page?.company || !page?.title;
  byId("spAutofillHint").textContent = !page ? "Checking whether the page has application fields." :
    !page.form ? "Open the application form to use your saved details." :
    !profileReady ? "Connect your Career Profile to use autofill." : "Fill application fields using your Career Profile.";
}

function renderPage() {
  byId("spCopilotTitle").textContent = page.title || (page.form ? "Application form" : "No job detected");
  const portal = portalLabel(page.rule);
  byId("spPortalName").textContent = portal || "Current page";
  byId("spCopilotMeta").textContent = [page.company, page.location].filter(Boolean).join(" · ") ||
    (page.manual ? "Pasted job description" : page.title || page.form ? "Details from the active tab" : "Open a job listing or application page.");
  byId("spPortalTier").textContent = page.manual ? "Using pasted description" : pageStatus(page);
  byId("spPortalDot").classList.toggle("ready", Boolean(page.description || page.form));
  const link = byId("spJobLink");
  const jobUrl = page.title ? safeJobUrl(page.url) : "";
  link.hidden = !jobUrl;
  if (jobUrl) link.href = jobUrl;
  else link.removeAttribute("href");
  const needsJobDetails = !page.description || !page.title || !page.company;
  byId("spOpenJobDetailsBtn").hidden = !needsJobDetails;
  byId("spPrepareStatus").textContent = !page.description
    ? "Use a default resume, or add a job description to tailor your documents."
    : needsJobDetails ? "Add the job title and company to generate a cover letter." : "";
  byId("spDocumentContext").textContent = page.description
    ? [page.title, page.company].filter(Boolean).join(" · ") || "Using the current job description"
    : "Open a listing or paste its description in Apply.";
  renderActions();
}

async function refreshPage() {
  const request = ++requestId;
  const tab = await getActiveTab();
  if (request !== requestId) return;
  const samePage = page?.tabId === tab?.id && page?.url === tab?.url;
  const previous = samePage ? page : null;
  if (!samePage) {
    byId("spCorrectionApproval").replaceChildren();
    byId("spDocumentOptions").open = false;
    page = null;
    byId("spStopAutofillBtn").hidden = true;
    byId("spAutofillProgress").hidden = true;
    byId("spCopilotTitle").textContent = "Checking your page…";
    byId("spCopilotMeta").textContent = "";
    byId("spPortalTier").textContent = "Checking…";
    byId("spJobLink").hidden = true;
    byId("spCopilotReviewCard").hidden = true;
    byId("spFinishStep").hidden = true;
    byId("spMatchOptions").open = false;
    byId("spCopilotMatchCard").hidden = true;
    byId("spManualJdInput").value = "";
    byId("spManualRole").value = "";
    byId("spManualCompany").value = "";
    byId("spManualJobDetails").open = false;
    byId("spCoverLetterOutput").value = "";
    byId("spAttachStatusBadge").textContent = "";
    byId("spExistingPdf").value = "";
    byId("spExistingPdfStatus").textContent = "";
    renderActions();
  }
  const next = await inspectPage(tab);
  if (request !== requestId) return;
  if (previous?.manual) {
    next.manual = true;
    next.description = previous.description;
    next.title = previous.title;
    next.company = previous.company;
  }
  page = previous && Object.entries(next).every(([key, value]) => key === "rule" || value === previous[key]) ? previous : next;
  renderPage();
  const outcome = await chrome.runtime.sendMessage({ type: "jobxapply:getApplicationState", tabId: page.tabId, expectedUrl: page.url }).catch(() => null);
  if (request === requestId && outcome) showApplicationState(outcome);
}

async function syncProfile() {
  const sequence = ++profileSyncSequence;
  showToast("Syncing profile…");
  let result = await chrome.runtime.sendMessage({ type: "jobxapply:getProfile", force: true, preview: true });
  if (sequence !== profileSyncSequence) return;
  if (result?.pullId) {
    result = await chrome.runtime.sendMessage({
      type: "jobxapply:applyProfilePull", pullId: result.pullId, keepDraft: profileFormDirty
    });
  }
  if (sequence !== profileSyncSequence) return;
  if (result?.conflict) throw new Error("The local draft was kept. Open the extension profile editor to review the cloud version.");
  if (!result?.ok || !hasProfile(result.profile?.payload || result.profile)) {
    throw new Error(result?.error || "No synced profile available. Connect on JobXApply first.");
  }
  if (!profileFormDirty) await loadStoredProfiles();
  await refreshPlan();
  showToast(profileFormDirty ? "Your unsaved profile edits were kept." : "Profile synced.");
}

async function refreshPlan() {
  const request = ++planRequest;
  const { jobxapplyToken } = await chrome.storage.local.get("jobxapplyToken");
  const badge = byId("spPlanBadge");
  const usage = byId("spUsage");
  if (!jobxapplyToken) {
    badge.hidden = true;
    usage.hidden = true;
    byId("spPlanDetail").textContent = "Connect your JobXApply account to see your plan.";
    return;
  }
  const response = await chrome.runtime.sendMessage({ type: "jobxapply:getEntitlement", force: true }).catch(() => null);
  if (request !== planRequest) return;
  const entitlement = response?.entitlement;
  if (!entitlement || entitlement.offlineFallback || !["free", "pro"].includes(entitlement.tier)) {
    badge.hidden = true;
    usage.hidden = true;
    byId("spPlanDetail").textContent = "Plan unavailable. Sync your profile or check your account on JobXApply.";
    return;
  }
  const pro = entitlement.tier === "pro";
  badge.textContent = pro ? "Pro" : "Free";
  badge.hidden = false;
  byId("spPlanDetail").textContent = pro ?
    `Pro Pass${entitlement.daysRemaining ? ` · ${entitlement.daysRemaining} days remaining` : ""}` :
    "Free · Unlimited basic autofill and tracking.";
  usage.replaceChildren();
  for (const [key, title] of [["atsMatches", "Match estimates"], ["tailoredResumeExports", "Targeted resumes"], ["tailoredCoverLetterExports", "Tailored cover letters"]]) {
    const metric = entitlement.usage?.[key];
    if (!metric || (!metric.unlimited && !Number.isFinite(metric.limit))) continue;
    const label = document.createElement("dt");
    const count = document.createElement("dd");
    label.textContent = title;
    count.textContent = metric.unlimited ? "Unlimited" : `${metric.used} of ${metric.limit} used`;
    usage.append(label, count);
  }
  usage.hidden = !usage.childElementCount;
}

async function executeAutofill(attachment = "") {
  if (filling) return;
  const job = page;
  filling = true;
  renderActions();
  byId("dashFillBtn").setAttribute("aria-busy", "true");
  const progress = byId("spAutofillProgress");
  progress.hidden = false;
  progress.textContent = "Starting autofill…";
  try {
    const result = await autofillPage(job, activeProfile, message => { progress.textContent = message; });
    if (page !== job) return;
    renderApplicationOutcome(result, attachment);
  } finally {
    filling = false;
    progress.hidden = true;
    byId("dashFillBtn").removeAttribute("aria-busy");
    renderActions();
  }
}

let lastApplicationOutcome;
function renderApplicationOutcome(result, attachment = "", moveFocus = true) {
  lastApplicationOutcome = result;
  const count = result?.filledCount || result?.filled || 0;
  const detail = byId("spReviewDetails");
  detail.replaceChildren();
  const summary = document.createElement("p");
  summary.textContent = result?.ok
    ? "Check the items below, then prepare any requested documents."
    : fillOutcome(result);
  detail.append(summary);
  byId("spReviewTitleHint").textContent = "";
  const labels = {
    "manual-review": "Confirm this field on the application",
    "missing-profile-information": "Add the value in Career Profile or enter it on this application",
    "ambiguous-mapping": "Review manually because the field purpose is unclear",
    "no-matching-option": "Choose a valid option on the application",
    "validation-failed": "The application did not retain or validate the value",
    "salary-review": "Confirm the currency and full annual amount in Career Profile or enter it manually.",
    "portal-reset": "The portal changed or cleared this value. Select it again on the form.",
    "document-required": "Prepare the document below or attach it on the job site"
  };
  const flags = (result?.results || []).map((item, index) => ({ item, index }))
    .filter(({ item }) => Object.hasOwn(labels, item.status));
  if (flags.length) {
    const required = flags.filter(({ item }) => item.required).length;
    byId("spReviewTitleHint").textContent = required ? `${required} required ${required === 1 ? "field needs" : "fields need"} attention` : "Review the remaining fields";
    flags.sort((a, b) => Number(Boolean(b.item.required)) - Number(Boolean(a.item.required)));
    const disclosure = document.createElement("details");
    disclosure.className = "inline-disclosure";
    disclosure.open = required > 0;
    const title = document.createElement("summary");
    title.textContent = `${flags.length} ${flags.length === 1 ? "item" : "items"} to review`;
    const list = document.createElement("ul");
    list.className = "review-field-list";
    const job = page;
    for (const { item, index } of flags) {
      const row = document.createElement("li");
      const field = String(item.field || "Field").replace(/([a-z])([A-Z])/g, "$1 $2");
      const name = document.createElement("strong");
      name.textContent = item.required ? `${field} (required)` : field;
      const reason = document.createElement("span");
      reason.textContent = labels[item.status];
      row.append(name, reason);
      if (job?.tabId && item.status !== "document-required") {
        const locate = document.createElement("button");
        locate.type = "button";
        locate.className = "button compact";
        locate.textContent = "Go to field";
        locate.setAttribute("aria-label", `Go to field: ${field}`);
        locate.onclick = async () => {
          try {
            const tab = await getActiveTab();
            if (page !== job || tab?.id !== job.tabId || tab.url !== job.url) throw new Error();
            const response = await chrome.tabs.sendMessage(job.tabId, {
              type: "jobxapply:focusReviewField", expectedUrl: job.url, index, field: item.field
            }, { frameId: 0 });
            if (!response?.ok) throw new Error();
          } catch {
            showToast("That field is no longer available. Review the form on the application page.");
          }
        };
        row.append(locate);
      }
      list.append(row);
    }
    disclosure.append(title, list);
    detail.append(disclosure);
  }
  if (attachment) {
    const note = document.createElement("p");
    note.textContent = attachment;
    detail.append(note);
  }
  byId("spReviewStatus").textContent = count ? `${count} filled` : "No fields filled";
  const card = byId("spCopilotReviewCard");
  card.hidden = false;
  byId("spFinishStep").hidden = !result?.ok;
  renderActions();
  if (moveFocus && !byId("dashboardView").hidden) {
    window.requestAnimationFrame(() => {
      const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      card.scrollIntoView({ block: "start", behavior: reduceMotion ? "instant" : "smooth" });
      card.querySelector("h2")?.focus({ preventScroll: true });
    });
  }

}

async function usageOperation(metric, handler) {
  const operationId = crypto.randomUUID();
  const gate = await chrome.runtime.sendMessage({ type: "jobxapply:authorizeUsage", metricKey: metric, operationId });
  if (!gate?.ok || gate.offlineFallback) {
    const when = gate?.resetsAt ? ` Resets ${new Date(gate.resetsAt).toLocaleDateString()}.` : "";
    throw new Error(gate?.code === "QUOTA_EXCEEDED" ? `Plan allowance reached.${when} See Plan details in Settings.` :
      gate?.error || "Usage authorization is unavailable. Try again online.");
  }
  let completed = false;
  try {
    await handler();
    completed = true;
  } finally {
    await chrome.runtime.sendMessage({ type: completed ? "jobxapply:completeUsage" : "jobxapply:releaseUsage", operationId }).catch(() => {});
  }
}

async function runMatch() {
  if (matching || !page?.description || !hasProfile(activeProfile)) return;
  const job = page;
  const profile = activeProfile;
  const result = assessProfileMatch(job, profile);
  const control = byId("spMatchResumeBtn");
  matching = true;
  control.setAttribute("aria-busy", "true");
  renderActions();
  try {
    const render = () => {
      if (job !== page || profile !== activeProfile) throw new Error("The job or Career Profile changed. Check the match again.");
      const summary = byId("spMatchSkillsSummary");
      summary.replaceChildren();
      const coverage = document.createElement("p");
      coverage.textContent = result.groups.length ? `${result.coverage}% of identified requirements assessed` :
        "No supported requirements were identified. Review the original listing.";
      summary.append(coverage);
      for (const [rows, label] of [[result.conflicts, "Required conditions not met"], [result.unknown, "Required conditions need confirmation"]]) {
        if (!rows.length) continue;
        const note = document.createElement("p");
        const title = document.createElement("strong");
        title.textContent = label;
        note.append(title, document.createTextNode(` · ${rows.map(item => item.label).join("; ")}`));
        summary.append(note);
      }
      const statuses = { meets: "Meets", partial: "Partially meets", conflict: "Does not meet", unknown: "Unknown" };
      for (const group of result.groups) {
        const section = document.createElement("details");
        section.className = "inline-disclosure";
        const heading = document.createElement("summary");
        heading.textContent = `${group.label} · ${group.rows.filter(item => item.status === "meets").length} of ${group.rows.length} met`;
        const requirements = document.createElement("ul");
        requirements.className = "review-field-list";
        for (const item of group.rows) {
          const li = document.createElement("li");
          const title = document.createElement("strong");
          title.textContent = item.label;
          const assessment = document.createElement("span");
          assessment.textContent = [statuses[item.status], item.evidence || "Check the listing and your Career Profile."].join(" · ");
          li.append(title, assessment);
          if (item.source && item.source !== item.label) {
            const source = document.createElement("span");
            source.textContent = `Listing: ${item.source}`;
            li.append(source);
          }
          requirements.append(li);
        }
        section.append(heading, requirements);
        summary.append(section);
      }
      byId("spMatchScoreBadge").textContent = result.score === null ? "Insufficient evidence" : `${result.score}%`;
      byId("spCopilotMatchCard").hidden = false;
      byId("spMatchMeter").parentElement.hidden = result.score === null;
      byId("spMatchMeter").style.width = `${result.score ?? 0}%`;
    };
    if (result.groups.length) await usageOperation("ats_match", render);
    else render();
  } finally {
    matching = false;
    control.removeAttribute("aria-busy");
    renderActions();
  }
}

async function prepareResume(mode, role = "", quick = false) {
  if (preparing) return;
  const job = page;
  const profile = activeProfile;
  const template = byId("spCopilotTemplate").value;
  if (!job?.tabId) return;
  const status = byId(quick ? "spQuickDocumentStatus" : "spAttachStatusBadge");
  const control = quick ? byId("spBuildTailoredBtn") : byId(mode === "download" ? "spResTabDownloadBtn" : "spPreviewPdfBtn");
  preparing = true;
  control.setAttribute("aria-busy", "true");
  renderActions();
  status.textContent = "Preparing your PDF…";
  try {
    const isCurrent = () => job === page && profile === activeProfile && template === byId("spCopilotTemplate").value;
    const fit = job.description ? JDMatcher.matchKnownSkills(job.description, profile) : null;
    const defaultResume = !role && (!fit || (fit.matched.length === 0 && fit.missing.length >= 3));
    let pdf;
    if (defaultResume) {
      const { jobxapplyDefaultResumes, jobxapplyEmail } = await chrome.storage.local.get(["jobxapplyDefaultResumes", "jobxapplyEmail"]);
      const stored = jobxapplyEmail && jobxapplyDefaultResumes?.owner === jobxapplyEmail.toLowerCase()
        ? jobxapplyDefaultResumes.byPersona?.[activeProfileId] : null;
      if (!isCurrent()) throw new Error("The job or Career Profile changed.");
      const master = stored ? { name: stored.fileName, data: `data:application/pdf;base64,${stored.fileData}` } :
        profile.uploadedDocs?.masterResume_doc;
      const data = /^data:application\/pdf;base64,([A-Za-z0-9+/=]+)$/i.exec(master?.data || "")?.[1];
      if (data && data.length <= 14_000_000 && atob(data.slice(0, 12)).startsWith("%PDF-")) {
        pdf = { fileData: data, fileName: master.name || "Resume.pdf", tabId: job.tabId, url: job.url, isCurrent };
      } else {
        status.textContent = "No saved default PDF. Creating a resume from Career Profile…";
        pdf = await prepareTargetedResume(job, "F01", isCurrent, "", true);
      }
    } else {
      pdf = await prepareTargetedResume(job, role ? "F01" : template, isCurrent, role);
    }
    const documentName = role ? `${role} resume` : defaultResume ? "Default resume" : "Targeted resume";
    if (mode === "download") {
      downloadTargetedResume(pdf);
      status.textContent = `${documentName} download started.`;
    } else if (mode === "preview") {
      openDocumentPreview({ title: documentName, pdf, status, isCurrent: pdf.isCurrent });
      status.textContent = `${documentName} ready to preview.`;
    } else {
      await attachTargetedResume(pdf);
      status.textContent = "File selected. Check upload status on the application page.";

    }
  } catch (error) {
    if (/unknown template id/i.test(error.message)) {
      error.message = "The hosted service does not offer this template yet. Choose a legacy template or use an existing resume.";
    }
    if (page === job) status.textContent = error.message;
    throw error;
  } finally {
    preparing = false;
    control.removeAttribute("aria-busy");
    renderActions();
  }
}

async function generateCoverLetter(notify = true) {
  if (drafting) return;
  const job = page;
  const profile = activeProfile;
  if (!job?.title || !job.company || !hasProfile(profile)) return;
  const control = byId("spResTabGenCoverBtn");
  drafting = true;
  control.setAttribute("aria-busy", "true");
  renderActions();
  try {
    await usageOperation("cover_letter_tailored_export", () => {
      if (job !== page || profile !== activeProfile) throw new Error("The job or Career Profile changed. Generate a new draft.");
      const skills = Array.isArray(profile.skills) ? profile.skills : String(profile.skills || "").split(/[,;\n]/);
      const matched = new Set(JDMatcher.matchKnownSkills(job.description, profile).matched.map(skill => skill.toLowerCase()));
      const letter = CoverLetterEngine.generateCoverLetter(profile, {
        verifiedOnly: true, companyName: job.company, role: job.title,
        matchedSkills: skills.map(skill => String(skill).trim()).filter(skill => matched.has(skill.toLowerCase()))
      });
      byId("spCoverLetterOutput").value = letter;
      if (notify) showToast("Cover letter draft ready to review.");
    });
  } finally {
    drafting = false;
    control.removeAttribute("aria-busy");
    renderActions();
  }
}
function renderTrackerList() {
  const container = byId("trackerList");
  const query = byId("spTrackerSearch").value.trim().toLowerCase();
  const found = applications.filter(record => [record.company, record.role, record.status].join(" ").toLowerCase().includes(query));
  container.replaceChildren();
  if (!found.length) {
    const empty = document.createElement("p");
    empty.className = "empty";
    empty.textContent = query ? "No applications match your search." : "No applications saved yet.";
    container.append(empty);
  }
  for (const record of found) {
    const row = document.createElement("div");
    row.className = "list-row tracker-list-row";
    const content = document.createElement("div");
    const link = safeJobUrl(record.url);
    const title = document.createElement(link ? "a" : "strong");
    title.textContent = record.role || "Untitled role";
    if (link) {
      title.href = link;
      title.target = "_blank";
      title.rel = "noopener";
    }
    const meta = document.createElement("p");
    const date = record.appliedAt ? new Date(record.appliedAt).toLocaleDateString() : record.date;
    meta.textContent = [record.company, date].filter(Boolean).join(" · ");
    content.append(title, meta);
    const status = document.createElement("span");
    status.className = "tag";
    status.textContent = record.status ? record.status[0].toUpperCase() + record.status.slice(1) : "Status unavailable";
    const remove = document.createElement("button");
    remove.className = "button compact delete";
    remove.textContent = "Remove";
    remove.setAttribute("aria-label", `Remove ${title.textContent} from this browser`);
    remove.addEventListener("click", async () => {
      if (!confirm("Remove this application from the extension’s tracker?")) return;
      await trackerStorageLock(async () => {
        const { jobxapplyApplications = [] } = await chrome.storage.local.get("jobxapplyApplications");
        await chrome.storage.local.set({ jobxapplyApplications: jobxapplyApplications.filter(app => app.id !== record.id) });
      });
      await loadTrackerData();
      showToast("Removed from this browser.");
    });
    row.append(content, status, remove);
    container.append(row);
  }
}

async function loadTrackerData() {
  const { jobxapplyApplications = [] } = await chrome.storage.local.get("jobxapplyApplications");
  applications = jobxapplyApplications;
  renderTrackerList();
  renderActions();
}

async function saveTrackerRecord(details, confirmSubmission = false) {
  if (tracking) return false;
  if (!details.company || !details.role) throw new Error("Enter the company and job title.");
  if (details.url && !safeJobUrl(details.url)) throw new Error("Enter an HTTP or HTTPS job URL.");
  tracking = true;
  renderActions();
  try {
    const app = await trackerStorageLock(async () => {
      const { jobxapplyApplications = [] } = await chrome.storage.local.get("jobxapplyApplications");
      const index = jobxapplyApplications.findIndex(record =>
        details.url && record.url === details.url ||
        record.company?.toLowerCase() === details.company.toLowerCase() && record.role?.toLowerCase() === details.role.toLowerCase());
      const existing = jobxapplyApplications[index];
      if (existing && !confirmSubmission) {
        showToast("This job is already in the tracker.");
        return false;
      }
      if (existing && !["saved", "preparing", "documents generated", "autofilled"].includes(existing.status?.toLowerCase())) {
        showToast("This job already has a later status. Open Tracker to review it.");
        return false;
      }
      const record = existing ? { ...existing, status: "submitted" } : {
        id: `app_${crypto.randomUUID()}`, appliedAt: Date.now(), ...details
      };
      if (existing) jobxapplyApplications[index] = record;
      else jobxapplyApplications.unshift(record);
      await chrome.storage.local.set({ jobxapplyApplications });
      return record;
    });
    if (!app) return false;
    await loadTrackerData();
    const reply = await chrome.runtime.sendMessage({ type: "jobxapply:syncTrackerApp", app, confirmSubmission }).catch(() => null);
    showToast(reply?.ok ? (confirmSubmission ? "Submission recorded in Tracker." : "Job saved to Tracker.") :
      "Saved in this browser. Website sync is unavailable.");
    return true;
  } finally {
    tracking = false;
    renderActions();
  }
}

async function trackCurrentJob(submitted = false) {
  if (!page) return;
  const tab = await getActiveTab();
  if (tab?.id !== page.tabId || tab?.url !== page.url) throw new Error("The active page changed. Refresh the job details.");
  if (!page.title || !page.company) {
    openView("trackerView");
    byId("trCompany").value = page.company;
    byId("trRole").value = page.title;
    byId("trUrl").value = safeJobUrl(page.url);
    byId("trCompany").closest("details").open = true;
    (page.company ? byId("trRole") : byId("trCompany")).focus();
    return;
  }
  if (submitted && !confirm("Have you already submitted this application on the employer’s website?")) return;
  await saveTrackerRecord({
    company: page.company, role: page.title, url: safeJobUrl(page.url),
    portal: portalLabel(page.rule) || new URL(page.url).hostname,
    location: page.location, status: submitted ? "submitted" : "saved"
  }, submitted);
}

async function addPersona() {
  const name = prompt("Enter a name for the new persona.")?.trim();
  if (!name) return;
  const id = `persona_${crypto.randomUUID()}`;
  await profileStorageLock(async () => {
    const current = await chrome.storage.local.get(PROFILE_KEYS);
    if (!sameProfile(renderedProfileState, current)) throw new Error("The saved profile changed. Reopen the profile first.");
    await chrome.storage.local.set({
      jobxapplyProfiles: { ...current.jobxapplyProfiles, [id]: { profileName: name } },
      jobxapplyProfile: { profileName: name }, jobxapplyActiveProfileId: id,
      ...profileEditMarker(current, id)
    });
  });
  await loadStoredProfiles();
  openView("profileView");
  byId("profFullName").closest("details").open = true;
  byId("profFullName").focus();
}

function action(id, handler) {
  byId(id).addEventListener("click", async () => {
    try { await handler(); }
    catch (error) { showToast(error?.message || "Action unavailable. Try again."); }
  });
}

setupNavigation();
byId("profileView").addEventListener("input", event => {
  if (event.target.id.startsWith("prof")) profileFormDirty = true;
});
action("spOpenFullTabBtn", () => chrome.tabs.create({ url: `${WEBSITE}/dashboard.html` }));
action("spRefreshJobBtn", refreshPage);
action("spSyncBtn", syncProfile);
action("setSyncNowBtn", syncProfile);
action("setSavePasscodeBtn", async () => {
  await profileStorageLock(() => chrome.storage.local.set({ jobxapplyPasscode: byId("setPasscode").value.trim() }));
  showToast("Vault key saved.");
});
action("setNewPersonaBtn", addPersona);
action("saveProfileBottomBtn", saveProfileFromForm);
action("dashFillBtn", () => executeAutofill());
action("spMatchResumeBtn", runMatch);
action("spOpenJobDetailsBtn", () => {
  byId("spMatchOptions").open = true;
  byId("spManualJobDetails").open = true;
  byId("spManualRole").focus();
});
action("spApplyManualJdBtn", async () => {
  const description = byId("spManualJdInput").value.trim();
  if (description.length < 45) throw new Error("Paste at least 45 characters from the job listing, including its responsibilities or requirements.");
  if (!page) await refreshPage();
  page = {
    ...page, description, manual: true,
    title: byId("spManualRole").value.trim() || page.title,
    company: byId("spManualCompany").value.trim() || page.company
  };
  byId("spCopilotMatchCard").hidden = true;
  renderPage();
  showToast("Job details saved for this tab.");
});
action("spUseExistingResumeBtn", () => {
  byId("spDocumentOptions").open = true;
  const picker = byId("spExistingPdf");
  picker.closest("details").open = true;
  picker.focus();
});
action("spGenerateRoleResumeBtn", async () => {
  byId("spDocumentOptions").open = true;
  await prepareResume("preview", byId("spResumeRole").value);
});
action("spBuildTailoredBtn", async () => {
  if (preparing) return;
  await prepareResume(byId("spPreviewBeforeAttach").checked ? "preview" : "attach", "", true);
});
action("spResTabDownloadBtn", () => prepareResume("download"));
action("spPreviewPdfBtn", () => prepareResume("preview"));
action("spAttachExistingBtn", async () => {
  if (preparing || !page?.form) return;
  const job = page;
  const status = byId("spExistingPdfStatus");
  preparing = true;
  renderActions();
  try {
    await attachExistingResume(byId("spExistingPdf").files[0], { ...job, isCurrent: () => page === job });
    status.textContent = "File selected. Check upload status on the application page.";
  } catch (error) {
    if (page === job) status.textContent = error.message;
    throw error;
  } finally {
    preparing = false;
    renderActions();
  }
});
byId("spExistingPdf").addEventListener("change", renderActions);
action("spResTabGenCoverBtn", () => generateCoverLetter());
action("spResTabCopyCoverBtn", async () => {
  await navigator.clipboard.writeText(byId("spCoverLetterOutput").value);
  showToast("Cover letter copied.");
});
function currentCoverPdf(text = byId("spCoverLetterOutput").value) {
  const job = page;
  const persona = activeProfile;
  return {
    fileName: "Cover_Letter.pdf",
    fileData: uint8ToBase64(buildCoverLetterPdf(text)),
    tabId: job?.tabId,
    url: job?.url,
    isCurrent: () => page === job && activeProfile === persona
  };
}

function openDocumentPreview({ title, pdf, letter, status, isCurrent }) {
  const dialog = byId("spDocumentPreview");
  const frame = byId("spPreviewFrame");
  const editor = byId("spPreviewLetter");
  const message = byId("spPreviewStatus");
  const attach = byId("spPreviewAttach");
  const source = pdf ? pdfObjectUrl(pdf) : "";
  byId("spPreviewTitle").textContent = title;
  byId("spPreviewLetterLabel").hidden = editor.hidden = Boolean(pdf);
  frame.hidden = !pdf;
  if (source) frame.src = source;
  editor.value = letter || "";
  message.textContent = "";
  attach.onclick = async () => {
    if (attach.disabled) return;
    attach.disabled = true;
    try {
      if (!isCurrent()) throw new Error("The active job or Career Profile changed.");
      await attachTargetedResume(pdf || currentCoverPdf(editor.value), pdf ? "resume" : "cover-letter");
      status.textContent = "File selected. Check the portal upload status.";
      dialog.close();
    } catch (error) {
      message.textContent = error.message;
    } finally {
      attach.disabled = false;
    }
  };
  dialog.addEventListener("close", () => {
    frame.removeAttribute("src");
    if (source) URL.revokeObjectURL(source);
    editor.value = "";
    attach.onclick = null;
  }, { once: true });
  dialog.showModal();
}

action("spQuickCoverBtn", async () => {
  const job = page;
  const profile = activeProfile;
  const isCurrent = () => job === page && profile === activeProfile;
  const status = byId("spQuickDocumentStatus");
  status.textContent = "Preparing your cover letter…";
  try {
    await generateCoverLetter(false);
    if (!isCurrent()) throw new Error("The active job or Career Profile changed.");
    const letter = byId("spCoverLetterOutput").value;
    if (!letter.trim()) throw new Error("No cover letter draft was generated.");
    if (byId("spPreviewBeforeAttach").checked) {
      openDocumentPreview({ title: "Cover letter", letter, status, isCurrent });
      status.textContent = "Cover letter ready to review.";
      return;
    }
    await attachTargetedResume(currentCoverPdf(letter), "cover-letter");
    status.textContent = "Cover letter selected. Check the portal upload status.";
  } catch (error) {
    status.textContent = error.message;
  }
});

action("spPreviewCoverBtn", () => {
  const job = page;
  const profile = activeProfile;
  openDocumentPreview({
    title: "Cover letter", letter: byId("spCoverLetterOutput").value,
    status: byId("spQuickDocumentStatus"), isCurrent: () => job === page && profile === activeProfile
  });
});
action("spDownloadCoverBtn", () => downloadTargetedResume(currentCoverPdf()));
action("spInsertCoverBtn", async () => {
  const job = page;
  const persona = activeProfile;
  const tab = await getActiveTab();
  if (page !== job || activeProfile !== persona || tab?.id !== job?.tabId || tab?.url !== job?.url) {
    throw new Error("The active job or Career Profile changed.");
  }
  const result = await chrome.tabs.sendMessage(job.tabId, {
    type: "jobxapply:insertCoverLetter", expectedUrl: job.url, text: byId("spCoverLetterOutput").value
  }, { frameId: 0 });
  if (!result?.ok) throw new Error(result?.error || "Copy the letter for manual entry.");
  showToast("Cover letter inserted. Review it on the application page.");
});
action("spReviewCorrectionsBtn", async () => {
  const job = page;
  const personaId = activeProfileId;
  const identity = await chrome.storage.local.get(["jobxapplyToken", "jobxapplyActiveProfileId"]);
  if (!identity.jobxapplyToken || !job?.form) return;
  const reviewed = await chrome.tabs.sendMessage(job.tabId, {
    type: "jobxapply:getCorrections", expectedUrl: job.url
  }, { frameId: 0 });
  if (page !== job || activeProfileId !== personaId) return;
  if (Array.isArray(reviewed?.results) && lastApplicationOutcome) {
    renderApplicationOutcome({ ...lastApplicationOutcome, results: reviewed.results }, "", false);
  }
  const list = byId("spCorrectionApproval");
  list.replaceChildren();
  const names = { city: "Current city", noticePeriodDays: "Notice period", savedAnswer: "Saved answers" };
  for (const answer of Array.isArray(reviewed?.answers) ? reviewed.answers : []) {
    if (!Object.hasOwn(names, answer.key) || typeof answer.value !== "string" || !answer.value.trim() ||
        answer.value.length > 120) continue;
    const card = document.createElement("div");
    const text = document.createElement("p");
    text.textContent = `${answer.label} · ${answer.value} → ${names[answer.key]}`;
    const approve = document.createElement("button");
    approve.type = "button";
    approve.className = "button compact";
    approve.textContent = "Approve and save";
    approve.onclick = async () => {
      approve.disabled = true;
      try {
        await profileStorageLock(async () => {
        const state = await chrome.storage.local.get(["jobxapplyProfileEdit", "jobxapplyToken", "jobxapplyEmail", "jobxapplyProfiles", "jobxapplyActiveProfileId", "jobxapplyProfile", "jobxapplyApprovedAnswers"]);
        if (page !== job || activeProfileId !== personaId || !state.jobxapplyEmail ||
            state.jobxapplyToken !== identity.jobxapplyToken || state.jobxapplyActiveProfileId !== identity.jobxapplyActiveProfileId) {
          throw new Error("The active job or Career Profile changed.");
        }
        const owner = state.jobxapplyEmail.toLowerCase();
        const inbox = state.jobxapplyApprovedAnswers?.owner === owner ? state.jobxapplyApprovedAnswers.entries : [];
        const entry = { id: "approved_" + crypto.randomUUID(), title: answer.label, aliases: answer.label, body: answer.value, profileId: personaId };
        const update = { jobxapplyApprovedAnswers: { owner, entries: [entry, ...inbox.filter(row =>
          row.profileId !== personaId || row.title !== entry.title)].slice(0, 100) } };
        if (answer.key !== "savedAnswer") {
          const profiles = { ...state.jobxapplyProfiles };
          const previous = profiles[personaId] || state.jobxapplyProfile;
          if (!previous) throw new Error("No active Career Profile.");
          const profile = { ...previous, [answer.key]: answer.value, updatedAt: Date.now() };
          profiles[personaId] = profile;
          Object.assign(update, { jobxapplyProfiles: profiles, jobxapplyProfile: profile }, profileEditMarker(state, personaId));
        }
        await chrome.storage.local.set(update);
        });
        approve.textContent = "Approved";
        showToast("Approved. You can import this answer in Career Profile → Saved answers.");
      } catch (error) {
        approve.disabled = false;
        showToast(error.message);
      }
    };
    const skip = document.createElement("button");
    skip.type = "button";
    skip.className = "button compact";
    skip.textContent = "Skip";
    skip.onclick = () => card.remove();
    card.append(text, approve, skip);
    list.append(card);
  }
  if (!list.children.length) list.textContent = "No reusable corrections found. Add other answers in Career Profile → Saved answers.";
});
action("spTrackJobBannerBtn", () => trackCurrentJob());
action("dashLogAppBtn", () => trackCurrentJob());
action("spMarkSubmittedBtn", () => trackCurrentJob(true));
action("trSaveBtn", async () => {
  const status = byId("trStatus").value.toLowerCase();
  if (["submitted", "applied"].includes(status) && !confirm("Have you already submitted this application on the employer’s website?")) return;
  const saved = await saveTrackerRecord({
    company: byId("trCompany").value.trim(), role: byId("trRole").value.trim(),
    url: byId("trUrl").value.trim(), status
  });
  if (saved) {
    byId("trCompany").value = "";
    byId("trRole").value = "";
    byId("trUrl").value = "";
    byId("trStatus").selectedIndex = 0;
  }
});
byId("spTrackerSearch").addEventListener("input", renderTrackerList);
byId("spCoverLetterOutput").addEventListener("input", renderActions);
byId("spPersonaSelect").addEventListener("change", async event => {
  const persona = event.target.value;
  if (profileFormDirty) {
    try { await saveProfileFromForm(); }
    catch (error) {
      event.target.value = activeProfileId;
      showToast(error.message);
      return;
    }
  }
  await profileStorageLock(async () => {
    const { jobxapplyProfiles } = await chrome.storage.local.get("jobxapplyProfiles");
    if (jobxapplyProfiles?.[persona]) {
      await chrome.storage.local.set({ jobxapplyActiveProfileId: persona, jobxapplyProfile: jobxapplyProfiles[persona] });
    }
  });
  await loadStoredProfiles();
  byId("spCopilotMatchCard").hidden = true;
  byId("spCoverLetterOutput").value = "";
  renderActions();
});
chrome.tabs.onActivated.addListener(() => refreshPage().catch(() => {}));
chrome.tabs.onUpdated.addListener((id, update, tab) => {
  if (tab.active && (update.url || update.status === "complete")) refreshPage().catch(() => {});
});
action("spStopAutofillBtn", async () => {
  if (page?.tabId) await chrome.runtime.sendMessage({
    type: "jobxapply:stopApplication", tabId: page.tabId, expectedUrl: page.url
  });
});
function showApplicationState(state) {
  byId("spStopAutofillBtn").hidden = !state.stage || state.stage === "Stopping autofill";
  const progress = byId("spAutofillProgress");
  progress.hidden = !state.stage;
  progress.textContent = state.stage || "";
  if (state.outcome) {
    if (!filling) renderApplicationOutcome(state.outcome, "", byId("spCopilotReviewCard").hidden);
    loadTrackerData().catch(() => {});
  }
}

chrome.runtime.onMessage.addListener(message => {
  if (message?.type === "jobxapply:applicationState" && message.tabId === page?.tabId && message.url === page?.url) {
    showApplicationState(message);
  }
  if (message?.type === "jobxapply:profileUpdated") {
    byId("spCopilotMatchCard").hidden = true;
    if (!profileFormDirty) loadStoredProfiles().then(renderActions).catch(() => {});
    refreshPlan().catch(() => {});
  }
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.jobxapplyApplications) loadTrackerData().catch(() => {});
});
Promise.all([refreshPage(), loadStoredProfiles(), loadTrackerData(), refreshPlan()])
  .catch(() => showToast("Could not load the workspace. Refresh and try again."));
