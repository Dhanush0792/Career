import { WEBSITE, autofillPage, fillOutcome, getActiveTab, hasProfile, inspectPage, pageStatus, portalLabel } from "./workspace-page.js";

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

function isExpiredSession(token) {
  if (!token) return false;
  try {
    const base64 = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const { exp } = JSON.parse(atob(base64));
    return Number.isFinite(exp) && exp * 1000 <= Date.now();
  } catch {
    return true;
  }
}

async function renderProfile() {
  const initial = await chrome.storage.local.get("jobxapplyToken");
  if (isExpiredSession(initial.jobxapplyToken)) {
    await chrome.runtime.sendMessage({ type: "jobxapply:renewGoogleSession" }).catch(() => null);
  }
  const local = await chrome.storage.local.get(profileKeys);
  const profiles = local.jobxapplyProfiles || {};
  const active = local.jobxapplyActiveProfileId || Object.keys(profiles)[0] || "default";
  profile = profiles[active] || local.jobxapplyProfile || {};
  const expired = isExpiredSession(local.jobxapplyToken);
  const signedIn = Boolean(local.jobxapplyToken && !expired);
  const connected = Boolean(signedIn || hasProfile(profile) ||
    Object.values(profiles).some(hasProfile));
  const indicator = byId("popupConnection");
  indicator.dataset.connected = String(signedIn);
  indicator.textContent = signedIn ? "Connected" : connected ? "Local profile" : "Disconnected";
  byId("loginView").hidden = signedIn;
  if (expired) setStatus("loginStatus", "Your session expired. Sign in again and reconnect. Local data is still available.", "warn");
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
  if (signedIn) {
    const res = await chrome.runtime.sendMessage({ type: "jobxapply:getEntitlement" }).catch(() => null);
    if (byId("autofillView").hidden || !res?.entitlement || res.entitlement.offlineFallback) return;
    const tier = res.entitlement.tier;
    if (tier === "pro" || tier === "free") {
      byId("popupPlanBadge").textContent = tier === "pro" ? "Pro" : "Free";
      byId("popupPlanBadge").hidden = false;
    }
  }
}

async function loginWithCode() {
  const input = byId("loginPasscodeInput");
  const code = input.value.trim().toUpperCase();
  if (!/^[0-9A-F]{24}$/.test(code)) {
    return setStatus("loginStatus", "Paste the code from Extension Setup.", "warn");
  }
  const button = byId("loginPasscodeBtn");
  if (button.disabled) return;
  button.disabled = true;
  setStatus("loginStatus", "Connecting…");
  try {
    const response = await fetch("https://jobxapply-backend.onrender.com/api/extension/pairing/redeem", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code }),
      signal: AbortSignal.timeout(15000)
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Pairing failed. Generate a new code.");
    const local = await chrome.storage.local.get(profileKeys);
    if (local.jobxapplyEmail && local.jobxapplyEmail.toLowerCase() !== result.email.toLowerCase()) {
      throw new Error("This browser has a saved profile for another account. Use a separate browser profile to connect that account.");
    }
    await chrome.storage.local.set({ jobxapplyToken: result.token, jobxapplyEmail: result.email, jobxapplyAccountId: result.accountId || null });
    input.value = "";
    await renderProfile();
    setStatus("status", "Account connected.", "success");
  } finally {
    button.disabled = false;
  }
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
    await renderProfile();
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
action("syncActiveWebBtn", () => chrome.tabs.create({ url: `${WEBSITE}/extension-setup.html` }), "loginStatus");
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
  if (!confirm("Disconnect this browser from cloud sync? Your local profile will stay on this device.")) return;
  await chrome.storage.local.remove(["jobxapplyToken", "jobxapplyEntitlement"]);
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
