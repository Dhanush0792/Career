import { WEBSITE, autofillPage, fillOutcome, getActiveTab, hasProfile, inspectPage, pageStatus, portalLabel } from "./workspace-page.js";
import { isAuthorizedAppOriginUrl } from "./shared.js";

const byId = id => document.getElementById(id);
const profileKeys = ["jobxapplyProfile", "jobxapplyProfiles", "jobxapplyActiveProfileId", "jobxapplyEmail", "jobxapplyPasscode", "jobxapplyToken"];
let profile = {};
let page;
let filling = false;
let pageRequest = 0;
let workspaceWindowId;

function setStatus(id, message = "", tone = "") {
  const node = byId(id);
  node.textContent = message;
  node.className = tone ? `status ${tone}` : "status";
}

function updateFillButton() {
  byId("apply").disabled = filling || !page?.form || !hasProfile(profile);
}

async function refreshPage() {
  const request = ++pageRequest;
  const next = await inspectPage();
  if (request !== pageRequest) return;
  page = next;
  byId("portalName").textContent = page.title || (page.form ? "Application form" : "No job detected");
  const portal = portalLabel(page.rule);
  byId("portalTier").textContent = [page.company, page.location, portal, pageStatus(page)].filter(Boolean).join(" · ");
  byId("portalDot").classList.toggle("ready", Boolean(page.form || page.description));
  updateFillButton();
}

async function renderProfile() {
  const local = await chrome.storage.local.get(profileKeys);
  const profiles = local.jobxapplyProfiles || {};
  const active = local.jobxapplyActiveProfileId || Object.keys(profiles)[0] || "default";
  profile = profiles[active] || local.jobxapplyProfile || {};
  const connected = Boolean(local.jobxapplyPasscode || local.jobxapplyToken || hasProfile(profile) ||
    Object.values(profiles).some(hasProfile));
  const indicator = byId("popupConnection");
  indicator.dataset.connected = String(connected);
  indicator.textContent = local.jobxapplyToken ? "Connected" : connected ? "Local profile" : "Disconnected";
  byId("loginView").hidden = connected;
  byId("autofillView").hidden = !connected;
  byId("popupPlanBadge").hidden = true;
  if (!connected) return;
  const name = profile.fullName || [profile.firstName, profile.lastName].filter(Boolean).join(" ");
  byId("profileName").textContent = name || (hasProfile(profile) ? "Career profile" : "Profile needed");
  byId("profileEmail").textContent = profile.email || local.jobxapplyEmail || (hasProfile(profile) ? "Saved on this browser" : "Sync your Career Profile to autofill.");
  for (const id of ["profileName", "profileEmail"]) {
    const item = byId(id);
    item.title = item.textContent;
  }
  byId("profileAvatar").textContent = name?.[0]?.toUpperCase() || "P";
  const selector = byId("personaSelect");
  selector.replaceChildren(...Object.entries(profiles).map(([key, value]) =>
    new Option(value?.profileName || value?.targetRole || value?.fullName || "Career profile", key, false, key === active)
  ));
  byId("personaGroup").style.display = "none";
  updateFillButton();
  if (local.jobxapplyToken) {
    const res = await chrome.runtime.sendMessage({ type: "jobxapply:getEntitlement" }).catch(() => null);
    if (byId("autofillView").hidden || !res?.entitlement || res.entitlement.offlineFallback) return;
    const tier = res.entitlement.tier;
    if (tier === "pro" || tier === "free") {
      byId("popupPlanBadge").textContent = tier === "pro" ? "Pro" : "Free";
      byId("popupPlanBadge").hidden = false;
    }
  }
}

async function readWebSession(tab, code = "") {
  if (!tab?.id || !isAuthorizedAppOriginUrl(tab.url)) return null;
  const expectedOrigin = new URL(tab.url).origin;
  const [entry] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    args: [expectedOrigin, code],
    func: (origin, pairingCode) => {
      if (location.origin !== origin) return null;
      const normalize = value => value.toUpperCase().replace(/[^A-Z0-9]/g, "");
      const storedCode = normalize(localStorage.getItem("jxa_pairing_code") || "");
      const given = normalize(pairingCode);
      const expires = Number(localStorage.getItem("jxa_pairing_expires"));
      if (pairingCode && (!(expires > Date.now()) || !storedCode || (given !== storedCode && `CB${given}` !== storedCode))) return null;
      const token = localStorage.getItem("jxa_token");
      if (!token) return null;
      const source = localStorage.getItem("jxa_local_profile") || localStorage.getItem("jxa_profile_cache") || localStorage.getItem("jxa_local_state");
      let profile;
      try { profile = JSON.parse(source); } catch (_) {}
      return {
        token,
        profile: profile?.profile || profile?.candidate_profile || profile,
        email: localStorage.getItem("jxa_user_email") || "",
        passcode: localStorage.getItem("jxa_passcode") || ""
      };
    }
  });
  return entry?.result || null;
}

async function connectWebTab(code = "") {
  const tabs = await chrome.tabs.query({});
  for (const tab of tabs.filter(item => isAuthorizedAppOriginUrl(item.url))) {
    const session = await readWebSession(tab, code).catch(() => null);
    if (!session) continue;
    const local = await chrome.storage.local.get(profileKeys);
    if (local.jobxapplyEmail && session.email && local.jobxapplyEmail.toLowerCase() !== session.email.toLowerCase()) {
      throw new Error("Disconnect the current account before connecting a different JobXApply account.");
    }
    const changes = { jobxapplyToken: session.token, jobxapplyEmail: session.email, jobxapplyPasscode: session.passcode };
    if (hasProfile(session.profile) && !hasProfile(local.jobxapplyProfile) && !Object.keys(local.jobxapplyProfiles || {}).length) {
      changes.jobxapplyProfiles = { default: session.profile };
      changes.jobxapplyProfile = session.profile;
      changes.jobxapplyActiveProfileId = "default";
    }
    await chrome.storage.local.set(changes);
    if (!hasProfile(session.profile)) {
      await chrome.runtime.sendMessage({ type: "jobxapply:getProfile", force: true }).catch(() => null);
    }
    return true;
  }
  return false;
}

async function loginWithCode() {
  const input = byId("loginPasscodeInput");
  const code = input.value.trim();
  if (!code) return setStatus("loginStatus", "Enter your pairing code or vault passcode.", "warn");
  setStatus("loginStatus", "Connecting…");
  const paired = await connectWebTab(code);
  if (!paired && /^(?:CB[ -]?)?\d{6}$/i.test(code)) {
    return setStatus("loginStatus", "Open the signed-in setup page with the matching code.", "warn");
  }
  if (!paired) {
    await chrome.storage.local.set({ jobxapplyPasscode: code });
    const result = await chrome.runtime.sendMessage({ type: "jobxapply:getProfile", force: true }).catch(() => null);
    if (!hasProfile(result?.profile?.payload || result?.profile)) {
      await chrome.storage.local.remove("jobxapplyPasscode");
      return setStatus("loginStatus", result?.error || "Could not unlock a saved profile with that passcode.", "error");
    }
  }
  input.value = "";
  await renderProfile();
  setStatus("status", "Extension connected.", "success");
}

async function fill() {
  if (filling) return;
  filling = true;
  updateFillButton();
  byId("apply").setAttribute("aria-busy", "true");
  setStatus("status", "Starting autofill…");
  try {
    const run = autofillPage(page, profile, message => setStatus("status", message));
    const opened = workspaceWindowId != null && chrome.sidePanel?.open
      ? chrome.sidePanel.open({ windowId: workspaceWindowId }).then(() => true, () => false) : Promise.resolve(false);
    const result = await run;
    if (!await opened && result?.ok) {
      const workspace = byId("openWorkspaceBtn");
      workspace.closest("details").open = true;
      workspace.focus();
    }
    setStatus("status", fillOutcome(result), result?.filledCount || result?.filled ? "success" : "warn");
  } finally {
    filling = false;
    byId("apply").removeAttribute("aria-busy");
    updateFillButton();

  }
}

async function openWorkspace() {
  if (workspaceWindowId != null && chrome.sidePanel?.open) {
    await chrome.sidePanel.open({ windowId: workspaceWindowId });
    window.close();
    return;
  }
  throw new Error("Open JobXApply from your browser’s side panel menu.");
}

async function sync() {
  setStatus("status", "Syncing profile…");
  const result = await chrome.runtime.sendMessage({ type: "jobxapply:getProfile", force: true });
  if (!hasProfile(result?.profile?.payload || result?.profile)) {
    throw new Error(result?.error || "No saved profile found. Open the website to finish setting it up.");
  }
  await renderProfile();
  setStatus("status", "Profile synced.", "success");
}

function action(id, handler, status = "status") {
  byId(id).addEventListener("click", async () => {
    try { await handler(); }
    catch (error) { setStatus(status, error?.message || "Action unavailable. Try again.", "error"); }
  });
}

action("apply", fill);
action("openWorkspaceBtn", openWorkspace);
action("loginGoogleBtn", () => chrome.tabs.create({ url: `${WEBSITE}/auth.html?source=extension` }), "loginStatus");
action("syncActiveWebBtn", async () => {
  setStatus("loginStatus", "Looking for a signed-in JobXApply tab…");
  if (!await connectWebTab()) {
    await chrome.tabs.create({ url: `${WEBSITE}/extension-setup.html` });
    return setStatus("loginStatus", "Sign in on the website, then connect again.", "warn");
  }
  await renderProfile();
}, "loginStatus");
action("loginPasscodeBtn", loginWithCode, "loginStatus");
byId("loginPasscodeInput").addEventListener("keydown", event => {
  if (event.key === "Enter") byId("loginPasscodeBtn").click();
});
action("syncCloud", sync);
action("syncWebTabBtn", async () => {
  const result = await chrome.runtime.sendMessage({ type: "jobxapply:syncToWebTab" });
  if (!result?.ok) throw new Error(result?.error || "Open the JobXApply website to sync.");
  setStatus("status", "Profile sent to JobXApply.", "success");
});
action("disconnectBtn", async () => {
  if (!confirm("Disconnect this browser and clear its cached profile?")) return;
    await chrome.storage.local.remove([...profileKeys, "jobxapplyEntitlement", "jobxapplyState"]);
  await renderProfile();
  setStatus("loginStatus", "Extension disconnected.");
});
byId("personaSelect").addEventListener("change", async event => {
  await chrome.storage.local.set({ jobxapplyActiveProfileId: event.target.value });
  await renderProfile();
});
chrome.runtime.onMessage.addListener(message => {
  if (message?.type === "jobxapply:profileUpdated") renderProfile().catch(() => {});
});
chrome.runtime.onMessage.addListener(message => {
  if (message?.type === "jobxapply:applicationState" && message.tabId === page?.tabId && message.url === page?.url && message.stage) {
    setStatus("status", message.stage);
  }
});
getActiveTab().then(tab => { workspaceWindowId = tab?.windowId; }).catch(() => {});
Promise.all([renderProfile(), refreshPage()]).catch(() => setStatus("loginStatus", "Could not read the extension state. Reopen the popup.", "error"));
