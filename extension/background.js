import { PROFILE_KEYS, profileStorageLock, sameWorkspace, sameProfile, pendingProfile, trackerStorageLock } from "./profile-sync-storage.js";
import { finishPendingAccountSwitch } from "./account-workspace.js";
import { getPortalRule, PORTAL_MAPS, decryptProfileData, encryptProfileData, isAuthorizedAppOriginUrl } from "./shared.js";
import { inspectPage, portalLabel } from "./workspace-page.js";

const SYNC_API = "https://jobxapply-backend.onrender.com/api";

if (chrome.sidePanel && chrome.sidePanel.setPanelBehavior) {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false }).catch(() => {});
}

const ENTITLEMENT_CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000; // 24h max offline grace

function resolveEffectiveCachedEntitlement(cached) {
  const now = Date.now();
  if (!cached || typeof cached !== "object") {
    return { tier: "free", planId: "free", status: "inactive", expiresAt: null, daysRemaining: 0, offlineFallback: true };
  }
  const cacheExpired = !cached.fetchedAt || (now - Number(cached.fetchedAt) > ENTITLEMENT_CACHE_MAX_AGE_MS);
  const subExpired = cached.expiresAt && now > Number(cached.expiresAt);
  if (cacheExpired || subExpired || cached.tier !== "pro") {
    return {
      tier: "free",
      planId: "free",
      status: subExpired ? "expired" : "inactive",
      expiresAt: cached.expiresAt || null,
      daysRemaining: 0,
      offlineFallback: cacheExpired
    };
  }
  return {
    ...cached,
    daysRemaining: cached.expiresAt ? Math.max(0, Math.ceil((Number(cached.expiresAt) - now) / 86400000)) : 30
  };
}

let entitlementSequence = 0;

async function fetchAuthoritativeEntitlement() {
  await accountWorkspaceReady;
  const sequence = ++entitlementSequence;
  const keys = [...PROFILE_KEYS.slice(0, 3), "jobxapplyToken", "jobxapplyEntitlement"];
  const before = await storage.get(keys);
  const unavailable = () => resolveEffectiveCachedEntitlement(null);
  if (accountTransition || !before.jobxapplyToken) return unavailable();
  let ent;
  try {
    const response = await authenticatedFetch(`${SYNC_API}/subscription`, {
      headers: { Authorization: `Bearer ${before.jobxapplyToken}` }, cache: "no-store"
    });
    if (response.ok) {
      const data = await response.json();
      const sub = data.subscription || {};
      ent = {
        tier: data.tier === "pro" ? "pro" : "free",
        planId: sub.planId || (data.tier === "pro" ? "pro" : "free"),
        status: sub.status || (data.tier === "pro" ? "active" : "inactive"),
        environment: sub.environment || "live",
        expiresAt: sub.expiresAt || null,
        daysRemaining: typeof sub.daysRemaining === "number" ? sub.daysRemaining : 0,
        usage: data.usage || null,
        fetchedAt: Date.now()
      };
    }
  } catch {
    // Offline reads can use an existing cache only for the same active workspace.
  }
  return profileStorageLock(async () => {
    const latest = await storage.get(keys);
    if (accountTransition || !latest.jobxapplyToken || !sameWorkspace(before, latest)) return unavailable();
    if (ent && sequence === entitlementSequence) {
      await storage.set({ jobxapplyEntitlement: ent });
      return ent;
    }
    return resolveEffectiveCachedEntitlement(latest.jobxapplyEntitlement);
  });
}

chrome.runtime.onStartup.addListener(() => {
  fetchAuthoritativeEntitlement().catch(() => {});
});

try {
  if (chrome.alarms) {
    chrome.alarms.create("jobxapplyEntitlementSync", { periodInMinutes: 15 });
    chrome.alarms.onAlarm.addListener((alarm) => {
      if (alarm?.name === "jobxapplyEntitlementSync") {
        fetchAuthoritativeEntitlement().catch(() => {});
      }
    });
  }
} catch (e) {}

let _lastFocusEntSync = 0;
function triggerDebouncedEntRefresh() {
  const now = Date.now();
  if (now - _lastFocusEntSync < 120000) return;
  _lastFocusEntSync = now;
  fetchAuthoritativeEntitlement().catch(() => {});
}
try {
  chrome.tabs?.onActivated?.addListener(triggerDebouncedEntRefresh);
  chrome.windows?.onFocusChanged?.addListener((winId) => {
    if (winId !== chrome.windows.WINDOW_ID_NONE) triggerDebouncedEntRefresh();
  });
} catch (e) {}

const storage = chrome.storage.local;
let accountTransition = false;
const accountWorkspaceReady = (async () => {
  if (storage.setAccessLevel) await storage.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });
  else throw new Error("This browser cannot isolate extension credentials.");
  await profileStorageLock(() => finishPendingAccountSwitch(storage));
})();
let accountWorkspaceOpen = false;
accountWorkspaceReady.then(() => { accountWorkspaceOpen = true; }, () => {});

let pendingDeviceRenewal;

async function installationId() {
  await accountWorkspaceReady;
  const saved = await storage.get("jobxapplyInstallationId");
  if (saved.jobxapplyInstallationId) return saved.jobxapplyInstallationId;
  const id = crypto.randomUUID();
  await storage.set({ jobxapplyInstallationId: id });
  return id;
}

async function deviceRequest(path, payload) {
  return fetch(`${SYNC_API}/extension/${path}`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...payload, installationId: await installationId() }),
    signal: AbortSignal.timeout(12000)
  });
}

async function renewDeviceSession() {
  await accountWorkspaceReady;
  if (accountTransition) return null;
  const keys = ["jobxapplyToken", "jobxapplyRenewalToken", "jobxapplyAccountId", "jobxapplyAccessExpiresAt"];
  const saved = await storage.get(keys);
  if (!saved.jobxapplyRenewalToken || saved.jobxapplyAccessExpiresAt > Date.now() + 60000) {
    return saved.jobxapplyToken;
  }
  const response = await deviceRequest("session/renew", { renewalToken: saved.jobxapplyRenewalToken });
  const current = await storage.get(keys);
  if (accountTransition || current.jobxapplyRenewalToken !== saved.jobxapplyRenewalToken ||
      current.jobxapplyAccountId !== saved.jobxapplyAccountId) return null;
  if (response.status === 401) {
    await storage.remove(["jobxapplyToken", "jobxapplyRenewalToken", "jobxapplyAccessExpiresAt", "jobxapplyEntitlement"]);
    return null;
  }
  if (!response.ok) throw new Error("Could not renew the extension session.");
  const value = await response.json();
  if (value.accountId !== saved.jobxapplyAccountId || !validDeviceCredentials(value)) return null;
  const latest = await storage.get(keys);
  if (accountTransition || latest.jobxapplyRenewalToken !== saved.jobxapplyRenewalToken ||
      latest.jobxapplyAccountId !== saved.jobxapplyAccountId) return null;
  await storage.set({
    jobxapplyToken: value.accessToken, jobxapplyRenewalToken: value.renewalToken,
    jobxapplyAccessExpiresAt: value.accessExpiresAt
  });
  return value.accessToken;
}

function validDeviceCredentials(value) {
  return /^jxa_at_[A-Za-z0-9_-]{43}$/.test(value?.accessToken || "") &&
    /^jxa_rt_[A-Za-z0-9_-]{43}$/.test(value?.renewalToken || "") &&
    Number.isSafeInteger(value?.accessExpiresAt) && value.accessExpiresAt > Date.now();
}

function activeDeviceToken() {
  if (!pendingDeviceRenewal) {
    pendingDeviceRenewal = renewDeviceSession().finally(() => { pendingDeviceRenewal = null; });
  }
  return pendingDeviceRenewal;
}

async function authenticatedFetch(url, options = {}) {
  const headers = new Headers(options.headers);
  const requested = headers.get("Authorization");
  const before = await storage.get([...PROFILE_KEYS.slice(0, 3), "jobxapplyToken"]);
  if (requested && requested !== `Bearer ${before.jobxapplyToken}`) {
    throw new Error("The account changed. Retry the operation.");
  }
  const token = await activeDeviceToken();
  const current = await storage.get(PROFILE_KEYS.slice(0, 3));
  if (accountTransition || !sameWorkspace(before, current)) {
    throw new Error("The account changed. Retry the operation.");
  }
  headers.delete("Authorization");
  if (token) headers.set("Authorization", "Bearer " + token);
  // Edge does not reliably attach Origin to privileged extension GET requests.
  if (token?.startsWith("jxa_at_") && (!options.method || options.method === "GET")) {
    const resource = url.slice(SYNC_API.length + 1);
    if (!["profile", "tracker", "subscription"].includes(resource)) throw new Error("Unsupported device read.");
    return fetch(`${SYNC_API}/extension/session/read?resource=${resource}`, { ...options, method: "POST", headers });
  }
  return fetch(url, { ...options, headers });
}

async function pairDevice(code) {
  await accountWorkspaceReady;
  if (accountTransition) throw new Error("An account change is already in progress.");
  accountTransition = true;
  try {
    if (pendingDeviceRenewal) await pendingDeviceRenewal.catch(() => {});
    const response = await deviceRequest("pairing/redeem", { code });
    const next = await response.json();
    if (!response.ok || typeof next.accountId !== "string" || !next.accountId ||
        typeof next.email !== "string" || !validDeviceCredentials(next)) {
      throw new Error(next.error || "Pairing failed. Generate a new code.");
    }

    const current = await storage.get(["jobxapplyAccountId", "jobxapplyEmail", "jobxapplyRenewalToken"]);
    next.email = next.email.trim().toLowerCase();
    const sameOwner = current.jobxapplyAccountId ? current.jobxapplyAccountId === next.accountId :
      !current.jobxapplyEmail || current.jobxapplyEmail.toLowerCase() === next.email;
    if (current.jobxapplyRenewalToken && !sameOwner) {
      const revoked = await deviceRequest("session/revoke", { renewalToken: current.jobxapplyRenewalToken });
      if (!revoked.ok) throw new Error("Could not disconnect the previous account. Retry before switching.");
    }
    await storage.set({ jobxapplyPendingAccount: next });
    return { ok: true, restarting: true };
  } catch (error) {
    accountTransition = false;
    throw error;
  }
}

async function disconnectDevice() {
  if (accountTransition) throw new Error("An account change is already in progress.");
  accountTransition = true;
  try {
    // Fence responses before waiting for network revocation. The old account ID
    // can become active again, but requests from this workspace cannot commit.
    await profileStorageLock(() => storage.set({ jobxapplyWorkspaceGeneration: crypto.randomUUID() }));
    if (pendingDeviceRenewal) await pendingDeviceRenewal.catch(() => {});
    const { jobxapplyRenewalToken } = await storage.get("jobxapplyRenewalToken");
    if (jobxapplyRenewalToken) {
      const response = await deviceRequest("session/revoke", { renewalToken: jobxapplyRenewalToken });
      if (!response.ok) throw new Error("Could not revoke this device yet. Try again.");
    }
    await storage.remove(["jobxapplyToken", "jobxapplyRenewalToken", "jobxapplyAccessExpiresAt", "jobxapplyEntitlement"]);
    return { ok: true };
  } finally {
    accountTransition = false;
  }
}

// Fetch maps from backend and cache locally
async function fetchAndCacheMaps() {
  try {
    const res = await fetch(`${SYNC_API}/maps`, { cache: "no-store" });
    if (!res.ok) return;
    const maps = await res.json();
    chrome.storage.local.set({ jobxapplyMaps: maps });
  } catch (e) {
    // ignore
  }
}

// initial fetch and periodic refresh
fetchAndCacheMaps();
setInterval(fetchAndCacheMaps, 1000 * 60 * 30); // refresh every 30 minutes


chrome.runtime.onInstalled.addListener(() => {
  const legacyKeys = {
    careerhubProfiles: "jobxapplyProfiles",
    careerhubActiveProfileId: "jobxapplyActiveProfileId",
    careerhubProfile: "jobxapplyProfile",
    careerhubState: "jobxapplyState",
    careerhubPasscode: "jobxapplyPasscode",
    careerhubMaps: "jobxapplyMaps"
  };
  chrome.storage.local.get([...Object.keys(legacyKeys), ...Object.values(legacyKeys)], stored => {
    const migration = {};
    for (const [oldKey, newKey] of Object.entries(legacyKeys)) {
      if (Object.hasOwn(stored, oldKey) && !Object.hasOwn(stored, newKey)) {
        migration[newKey] = stored[oldKey];
      }
    }
    if (Object.keys(migration).length) chrome.storage.local.set(migration);
  });

  // Reuse the manifest's dependency order for tabs already open at install time.
  const contentFiles = chrome.runtime.getManifest().content_scripts
    ?.find(entry => entry.js?.includes("content.js"))?.js;
  if (!contentFiles) return;
  chrome.tabs.query({}, (tabs) => {
    for (const tab of tabs) {
      if (!tab.url || tab.url.startsWith("chrome://") || tab.url.startsWith("edge://") || tab.url.startsWith("about:") || tab.url.startsWith("chrome-extension://")) {
        continue;
      }
      chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: contentFiles
      }).catch(err => {
        console.warn(`Could not inject content script into tab ${tab.id} (${tab.url}):`, err);
      });
    }
  });
});

async function decryptAllProfiles(profilesMap, passcode) {
  const decryptedMap = {};
  if (!profilesMap || typeof profilesMap !== "object") return decryptedMap;
  for (const key of Object.keys(profilesMap)) {
    const p = profilesMap[key];
    if (p.encryptedBlob && passcode) {
      try {
        decryptedMap[key] = await decryptProfileData(p, passcode);
      } catch (e) {
        console.error(`Failed to decrypt profile '${key}':`, e);
        decryptedMap[key] = p;
      }
    } else {
      decryptedMap[key] = p;
    }
  }
  return decryptedMap;
}

let profilePullSequence = 0;
let reviewedPull = null;

async function loadCloudProfile(passcode) {
  const res = await authenticatedFetch(`${SYNC_API}/profile`);
  if (!res.ok) throw new Error(res.status === 401
    ? "Sign in with Google and reconnect. Local data was kept."
    : "Cloud profile is unavailable. Local data was kept.");
  const state = await res.json();
  const source = state.profiles || {};
  const profiles = Object.keys(source).length ? source : (state.profile ? { default: state.profile } : {});
  const decrypted = passcode ? await decryptAllProfiles(profiles, passcode) : profiles;
  const activeProfileId = state.activeProfileId || "default";
  return { ...state, activeProfileId, profiles: decrypted };
}

function profileReadResult(state, requestedId) {
  const id = requestedId && Object.hasOwn(state.profiles || {}, requestedId) ? requestedId : state.activeProfileId;
  return { ok: true, profile: state.profiles?.[id] || {}, activeProfileId: id, profiles: state.profiles, state };
}

function upcomingProfileConflict(state, activeProfileId) {
  return { id: crypto.randomUUID(), state, activeProfileId };
}

async function storeProfileConflict(current, state) {
  const review = upcomingProfileConflict(state, current.jobxapplyActiveProfileId);
  await chrome.storage.local.set({ jobxapplyProfileConflict: review });
  return { ok: false, conflict: true, current: state, conflictId: review.id,
    error: "The cloud and this device have different changes. Review before replacing the local draft." };
}

async function commitCloudProfile(latest, state, replaceLocal = false) {
  const result = profileReadResult(state, latest.jobxapplyActiveProfileId);
  const update = {
    jobxapplyState: state,
    jobxapplyProfiles: result.profiles,
    jobxapplyActiveProfileId: result.activeProfileId,
    jobxapplyProfile: result.profile,
    jobxapplyProfileEdit: null,
    jobxapplyProfileConflict: null
  };
  if (replaceLocal) {
    update.jobxapplyProfileRecovery = {
      profile: latest.jobxapplyProfile, profiles: latest.jobxapplyProfiles,
      state: latest.jobxapplyState, activeProfileId: latest.jobxapplyActiveProfileId
    };
  }
  await chrome.storage.local.set(update);
  chrome.runtime.sendMessage({ type: "jobxapply:profileUpdated" }).catch(() => {});
  return result;
}

async function syncProfileFromServer({ preview = false, passcode } = {}) {
  const sequence = ++profilePullSequence;
  reviewedPull = null;
  const before = await chrome.storage.local.get(PROFILE_KEYS);
  const state = await loadCloudProfile(passcode ?? before.jobxapplyPasscode);
  return profileStorageLock(async () => {
    const latest = await chrome.storage.local.get(PROFILE_KEYS);
    if (accountTransition || sequence !== profilePullSequence || !sameWorkspace(before, latest) ||
        before.jobxapplyActiveProfileId !== latest.jobxapplyActiveProfileId) {
      return { ok: false, error: "The profile changed while syncing. Local data was kept." };
    }
    if (!Number.isSafeInteger(state.version) || state.version < Number(latest.jobxapplyState?.version || 0)) {
      return { ok: false, error: "Ignored an older cloud revision. Local data was kept." };
    }
    if (!sameProfile(before, latest) || pendingProfile(latest)) return storeProfileConflict(latest, state);
    if (!Object.keys(state.profiles).length || Object.values(state.profiles).some(profile => profile?.encryptedBlob)) {
      return { ok: false, error: "No readable cloud profile. Check your vault key. Local data was kept." };
    }
    if (preview) {
      reviewedPull = { ...upcomingProfileConflict(state, latest.jobxapplyActiveProfileId), before: latest, sequence };
      return { ...profileReadResult(state, latest.jobxapplyActiveProfileId), pullId: reviewedPull.id };
    }
    return commitCloudProfile(latest, state);
  });
}

async function applyProfilePull(message) {
  return profileStorageLock(async () => {
    const latest = await chrome.storage.local.get(PROFILE_KEYS);
    if (accountTransition) return { ok: false, error: "The account changed. Local data was kept." };
    const preview = reviewedPull;
    if (message.pullId && preview?.id === message.pullId && preview.sequence === profilePullSequence) {
      reviewedPull = null;
      if (!sameWorkspace(preview.before, latest) || preview.activeProfileId !== latest.jobxapplyActiveProfileId) {
        return { ok: false, error: "The active profile changed. Local data was kept." };
      }
      if (message.keepDraft || !sameProfile(preview.before, latest)) return storeProfileConflict(latest, preview.state);
      return commitCloudProfile(latest, preview.state);
    }
    const conflict = latest.jobxapplyProfileConflict;
    if (message.conflictId && conflict?.id === message.conflictId &&
        conflict.activeProfileId === latest.jobxapplyActiveProfileId &&
        Number(conflict.state.version) >= Number(latest.jobxapplyState?.version || 0) &&
        !Object.values(conflict.state.profiles || {}).some(profile => profile?.encryptedBlob)) {
      profilePullSequence++;
      reviewedPull = null;
      return commitCloudProfile(latest, conflict.state, true);
    }
    return { ok: false, error: "This cloud version is no longer current. Fetch the profile again." };
  });
}

async function pushProfileToServer(message) {
  const before = await chrome.storage.local.get(PROFILE_KEYS);
  const persona = before.jobxapplyActiveProfileId || "default";
  if ((message.activeProfileId && message.activeProfileId !== persona) ||
      (message.expectedEdit && message.expectedEdit !== before.jobxapplyProfileEdit?.[persona])) {
    return { ok: false, error: "The local draft changed. Review it before saving." };
  }
  if (message.expectedVersion !== undefined && message.expectedVersion !== before.jobxapplyProfileConflict?.state?.version) {
    return { ok: false, error: "The reviewed cloud revision changed. Review the conflict again." };
  }
  const version = Number(message.expectedVersion ?? before.jobxapplyState?.version ?? 0);
  const passcode = before.jobxapplyPasscode;
  const cloudConflict = current => profileStorageLock(async () => {
    const latest = await chrome.storage.local.get(PROFILE_KEYS);
    if (accountTransition || !sameWorkspace(before, latest) || before.jobxapplyActiveProfileId !== latest.jobxapplyActiveProfileId ||
        Number(current.version) < Number(latest.jobxapplyState?.version || 0)) {
      return { ok: false, error: "The active draft changed. Your local data was kept." };
    }
    return storeProfileConflict(latest, current);
  });

  let profiles = message.profiles;
  if (!profiles && message.profile) {
    const res = await authenticatedFetch(`${SYNC_API}/profile`);
    if (!res.ok) throw new Error("Cloud profile could not be read. Your local edits were kept.");
    const state = await res.json();
    const original = state.profiles || (state.profile ? { default: state.profile } : {});
    if (Number(state.version || 0) !== version) {
      return cloudConflict({ ...state, profiles: passcode ? await decryptAllProfiles(original, passcode) : original });
    }
    const stored = original[persona] || {};
    const previous = stored.encryptedBlob ? await decryptProfileData(stored, passcode) : stored;
    const incoming = message.profile.encryptedBlob ? await decryptProfileData(message.profile, passcode) : message.profile;
    const merged = { ...previous, ...incoming, id: persona };
    profiles = { ...original, [persona]: passcode ? await encryptProfileData(merged, passcode) : merged };
  }
  if (!profiles || typeof profiles !== "object") return { ok: false, error: "No local profile to sync." };
  const latest = await chrome.storage.local.get(PROFILE_KEYS);
  if (accountTransition || !sameProfile(before, latest)) {
    return { ok: false, error: "The local draft changed. Review it before saving." };
  }
  const response = await authenticatedFetch(`${SYNC_API}/profile`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ profiles, activeProfileId: persona, origin: "extension", version, expectedVersion: version })
  });
  const body = await response.json().catch(() => ({}));
  if (response.status === 409 && body.current) {
    const original = body.current.profiles || {};
    return cloudConflict({ ...body.current, profiles: passcode ? await decryptAllProfiles(original, passcode) : original });
  }
  if (response.status === 409) {
    const current = await loadCloudProfile(passcode);
    return cloudConflict(current);
  }
  if (!response.ok || !body.state) return { ok: false, error: body.error || "Cloud save failed. Your local edits were kept." };
  const source = body.state.profiles || profiles;
  const cloud = { ...body.state, profiles: passcode ? await decryptAllProfiles(source, passcode) : source };
  return profileStorageLock(async () => {
    const current = await chrome.storage.local.get(PROFILE_KEYS);
    if (accountTransition || !sameWorkspace(before, current) || before.jobxapplyActiveProfileId !== current.jobxapplyActiveProfileId) {
      return { ok: false, error: "The active profile changed. The current local draft was kept." };
    }
    if (Object.values(cloud.profiles).some(profile => profile?.encryptedBlob)) {
      return { ok: false, error: "Cloud save could not be read with this vault key. The local draft was kept." };
    }
    if (!sameProfile(before, current)) {
      if (Number(cloud.version) > Number(current.jobxapplyState?.version || 0)) return storeProfileConflict(current, cloud);
      return { ok: false, error: "The newer local draft was kept." };
    }
    const edits = { ...current.jobxapplyProfileEdit };
    delete edits[persona];
    const localProfiles = { ...cloud.profiles };
    for (const id of Object.keys(edits)) {
      if (current.jobxapplyProfiles?.[id]) localProfiles[id] = current.jobxapplyProfiles[id];
    }
    await chrome.storage.local.set({
      jobxapplyState: cloud, jobxapplyProfiles: localProfiles, jobxapplyActiveProfileId: persona,
      jobxapplyProfile: localProfiles[persona] || {}, jobxapplyProfileEdit: edits, jobxapplyProfileConflict: null
    });
    return { ok: true, state: cloud };
  });
}

function getBaseDomain(hostname) {
  const parts = hostname.replace("www.", "").split(".");
  if (parts.length > 2) {
    const pen = parts[parts.length - 2];
    if (["co", "com", "net", "org", "gov", "edu"].includes(pen) && parts.length > 2) {
      return parts.slice(-3).join(".");
    }
    return parts.slice(-2).join(".");
  }
  return parts.join(".");
}

function resolveOfflineAutofillFallback(rawEntitlement, operationId) {
  const cached = resolveEffectiveCachedEntitlement(rawEntitlement);
  const cacheFresh = rawEntitlement && rawEntitlement.fetchedAt &&
    (Date.now() - Number(rawEntitlement.fetchedAt) < 24 * 60 * 60 * 1000);
  if (cacheFresh && cached.tier === "pro") {
    return { ok: true, operationId, tier: "pro", offlineCached: true };
  }
  if (cacheFresh && cached.usage && cached.usage.autofills && cached.usage.autofills.remaining > 0) {
    cached.usage.autofills.remaining = Math.max(0, cached.usage.autofills.remaining - 1);
    cached.usage.autofills.used = Number(cached.usage.autofills.used || 0) + 1;
    chrome.storage.local.set({ jobxapplyEntitlement: cached });
    return { ok: true, operationId, tier: "free", offlineCached: true, remaining: cached.usage.autofills.remaining };
  }
  return {
    ok: false,
    code: "ENTITLEMENT_UNAVAILABLE",
    error: "Reconnect to the internet to verify your monthly autofill quota.",
    upgradeUrl: "https://jobxapply.netlify.app/pricing.html?source=extension_offline"
  };
}

function authorizeAutofillRequest({ portal = "unknown", portalHost = "", operationId: customOpId = "" }) {
  return new Promise((resolve) => {
    chrome.storage.local.get(["jobxapplyToken", "jobxapplyEntitlement"], async (res) => {
      const token = res.jobxapplyToken;
      const operationId = customOpId || `ext_af_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

      if (!token) {
        resolve({
          ok: false,
          code: "AUTH_REQUIRED",
          error: "Please sign in to JobXApply to use Smart Autofill.",
          upgradeUrl: "https://jobxapply.netlify.app/auth.html?source=extension"
        });
        return;
      }

      try {
        const resp = await authenticatedFetch(`${SYNC_API}/usage/autofill/authorize`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${token}`
          },
          body: JSON.stringify({
            operationId,
            portal: portal || "unknown",
            urlHost: portalHost || ""
          })
        });
        const data = await resp.json().catch(() => ({}));
        if (resp.ok && data.ok) {
          resolve({
            ok: true,
            operationId: data.operationId || operationId,
            tier: data.tier || "free",
            remaining: data.remaining
          });
          return;
        }
        if (resp.status === 401) {
          resolve({
            ok: false,
            code: "AUTH_REQUIRED",
            error: data.error || "Session expired. Please sign in to JobXApply again.",
            upgradeUrl: "https://jobxapply.netlify.app/auth.html?source=extension"
          });
          return;
        }
        // Fall back to bounded local entitlement cache on 404 or 5xx transient server/deploy errors
        if (resp.status === 404 || resp.status >= 500) {
          resolve(resolveOfflineAutofillFallback(res.jobxapplyEntitlement, operationId));
          return;
        }
        fetchAuthoritativeEntitlement().catch(() => {});
        resolve({
          ok: false,
          code: data.code || "QUOTA_EXCEEDED",
          upgradeRequired: Boolean(data.upgradeRequired || resp.status === 403),
          error: data.error || "Monthly autofill quota reached. Upgrade to Pro for unlimited autofills.",
          upgradeUrl: "https://jobxapply.netlify.app/pricing.html?source=extension_quota"
        });
      } catch (err) {
        resolve(resolveOfflineAutofillFallback(res.jobxapplyEntitlement, operationId));
      }
    });
  });
}

function settleAutofillRequest(endpoint, operationId) {
  return new Promise((resolve) => {
    chrome.storage.local.get(["jobxapplyToken"], async (res) => {
      if (!res.jobxapplyToken || !operationId) {
        resolve({ ok: true });
        return;
      }
      try {
        await authenticatedFetch(`${SYNC_API}/usage/autofill/${endpoint}`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${res.jobxapplyToken}`
          },
          body: JSON.stringify({ operationId })
        });
        if (endpoint === "complete") {
          await fetchAuthoritativeEntitlement();
        }
      } catch (e) {}
      resolve({ ok: true });
    });
  });
}

function isExtensionPageSender(sender) {
  if (!sender || sender.id !== chrome.runtime.id) return false;
  const extOrigin = `chrome-extension://${chrome.runtime.id}/`;
  return typeof sender.url === "string" && sender.url.startsWith(extOrigin);
}

function isAuthorizedCustomMapSender(sender, normalizedDomain) {
  if (isExtensionPageSender(sender)) return true;
  try {
    if (!sender?.tab?.url) return false;
    const tabUrl = new URL(sender.tab.url);
    if (tabUrl.protocol !== "http:" && tabUrl.protocol !== "https:") return false;
    const tabDomain = getBaseDomain(tabUrl.hostname.toLowerCase());
    if (!tabDomain || tabDomain !== normalizedDomain) return false;
    if (sender.url) {
      const senderUrl = new URL(sender.url);
      if (senderUrl.protocol !== "http:" && senderUrl.protocol !== "https:") return false;
      if (getBaseDomain(senderUrl.hostname.toLowerCase()) !== normalizedDomain) return false;
    }
    return true;
  } catch (_) {
    return false;
  }
}

const EXTENSION_PAGE_ONLY_TYPES = new Set([
  "jobxapply:getProfile",
  "jobxapply:applyProfilePull",
  "jobxapply:renewDeviceSession",
  "jobxapply:pairDevice",
  "jobxapply:disconnectDevice",
  "jobxapply:setProfile",
  "jobxapply:syncToWebTab",
  "jobxapply:refreshEntitlement",
  "jobxapply:captureTab",
  "jobxapply:logApplication",
  "jobxapply:syncTrackerApp",
  "jobxapply:deleteCustomMap",
  "jobxapply:reportMapIssue",
  "jobxapply:getEntitlement",
  "jobxapply:authorizeUsage",
  "jobxapply:completeUsage",
  "jobxapply:releaseUsage",
  "jobxapply:openUpgrade"
]);

async function verifyWebsiteAccount(token) {
  if (typeof token !== "string" || !token || token.length > 10000) return null;
  const { jobxapplyAccountId } = await storage.get("jobxapplyAccountId");
  if (!jobxapplyAccountId || accountTransition) return null;
  const response = await fetch(`${SYNC_API}/extension/session/verify`, {
    method: "POST", headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(8000)
  });
  if (!response.ok || (await response.json()).accountId !== jobxapplyAccountId) return null;
  const current = await storage.get("jobxapplyAccountId");
  return !accountTransition && current.jobxapplyAccountId === jobxapplyAccountId ? jobxapplyAccountId : null;
}

// External messaging channel from exact authorized web origin (externally_connectable)
chrome.runtime.onMessageExternal.addListener((message, sender, sendResponse) => {
  const senderUrl = sender?.origin || sender?.url || "";
  if (!isAuthorizedAppOriginUrl(senderUrl)) {
    console.warn("[JobXApply] Rejected external message from unauthorized origin:", senderUrl);
    sendResponse({ ok: false, error: "Unauthorized origin" });
    return false;
  }
  if (!message || typeof message.type !== "string") {
    sendResponse({ ok: false, error: "Invalid message" });
    return false;
  }
  if (!accountWorkspaceOpen || accountTransition) {
    sendResponse({ ok: false, error: "The account workspace is changing." });
    return false;
  }
  if (message.type === "jobxapply:ping") {
    sendResponse({ ok: true, active: true, version: chrome.runtime.getManifest()?.version || "1.0.0" });
    return false;
  }
  verifyWebsiteAccount(message.webToken).then(accountId => {
    if (!accountId) sendResponse({ ok: false, error: "Connect the same JobXApply account in this browser." });
    else handleWebsiteAccountMessage(message, sendResponse);
  }).catch(() => sendResponse({ ok: false, error: "Could not verify the website account." }));
  return true;
});

function handleWebsiteAccountMessage(message, sendResponse) {
  if (accountTransition) {
    sendResponse({ ok: false, error: "The account workspace is changing." });
    return false;
  }
  if (message.type === "jobxapply:refreshEntitlement") {
    fetchAuthoritativeEntitlement().then((ent) => sendResponse({ ok: true, entitlement: ent }));
    return true;
  }
  if (message.type === "jobxapply:requestExtensionProfile") {
    chrome.storage.local.get(["jobxapplyProfiles", "jobxapplyActiveProfileId", "jobxapplyProfile"], (res) => {
      const profile = res.jobxapplyProfiles?.[res.jobxapplyActiveProfileId] || res.jobxapplyProfile || {};
      sendResponse({ ok: true, profile });
    });
    return true;
  }
  if (message.type === "jobxapply:readApprovedAnswers") {
    chrome.storage.local.get(["jobxapplyToken", "jobxapplyEmail", "jobxapplyActiveProfileId", "jobxapplyApprovedAnswers"], state => {
      const owner = String(state.jobxapplyEmail || "").toLowerCase();
      const profileId = state.jobxapplyActiveProfileId || "default";
      const inbox = state.jobxapplyApprovedAnswers;
      const allowed = state.jobxapplyToken && owner && owner === String(message.email || "").toLowerCase() && profileId === message.profileId;
      if (!allowed) { sendResponse({ ok: false }); return; }
      sendResponse({ ok: true, entries: inbox?.owner === owner ? inbox.entries.filter(row => row.profileId === profileId) : [] });
    });
    return true;
  }
  if (message.type === "jobxapply:saveDefaultResume") {
    profileStorageLock(async () => {
      if (accountTransition) throw new Error("The active account changed.");
      const { jobxapplyToken, jobxapplyEmail, jobxapplyActiveProfileId = "default", jobxapplyDefaultResumes } =
        await chrome.storage.local.get(["jobxapplyToken", "jobxapplyEmail", "jobxapplyActiveProfileId", "jobxapplyDefaultResumes"]);
      if (!jobxapplyToken || !jobxapplyEmail || jobxapplyEmail.toLowerCase() !== String(message.email || "").toLowerCase() ||
          jobxapplyActiveProfileId !== message.persona) throw new Error("Sync the same account and persona in JobXApply first.");
      const { fileData } = message;
      if (typeof fileData !== "string" || fileData.length > 2097152 || !/^[A-Za-z0-9+/]+={0,2}$/.test(fileData) ||
          !atob(fileData.slice(0, 12)).startsWith("%PDF-")) throw new Error("The default resume is not a supported PDF.");
      const owner = jobxapplyEmail.toLowerCase();
      const byPersona = jobxapplyDefaultResumes?.owner === owner ? { ...jobxapplyDefaultResumes.byPersona } : {};
      byPersona[jobxapplyActiveProfileId] = {
        fileData, fileName: String(message.fileName || "Resume.pdf").slice(0, 160)
      };
      await chrome.storage.local.set({ jobxapplyDefaultResumes: { owner, byPersona } });
      return { ok: true };
    }).then(sendResponse, error => sendResponse({ ok: false, error: error.message }));
    return true;
  }
  if (message.type === "jobxapply:saveWebProfileToExtension") {
    const incoming = message.profile;
    if (!incoming || typeof incoming !== "object") {
      sendResponse({ ok: false, error: "Invalid profile" });
      return false;
    }
    profileStorageLock(async () => {
      const local = await chrome.storage.local.get(PROFILE_KEYS);
      if (accountTransition) return { ok: false, error: "The active account changed." };
      const persona = message.activeProfileId || local.jobxapplyActiveProfileId || "default";
      if (typeof persona !== "string" || !/^[A-Za-z0-9_-]{1,120}$/.test(persona) ||
          ["__proto__", "constructor", "prototype"].includes(persona)) return { ok: false, error: "Invalid persona." };
      const version = Number(message.version);
      if (!Number.isSafeInteger(version) || version <= Number(local.jobxapplyState?.version || 0)) {
        return { ok: false, error: "Ignored an already reviewed or older website revision." };
      }
      if (pendingProfile(local)) {
        return { ok: false, error: "Local profile edits are pending. Use Sync profile to review the cloud revision." };
      }
      const state = { ...local.jobxapplyState, version, activeProfileId: persona,
        profiles: { ...local.jobxapplyProfiles, [persona]: incoming } };
      return commitCloudProfile(local, state);
    }).then(sendResponse, error => sendResponse({ ok: false, error: error.message }));
    return true;
  }
  sendResponse({ ok: false, error: "Unsupported external message type" });
  return false;
}

const applicationWorkflows = new Map();

function notifyApplication(workflow, update) {
  workflow.update = update;
  chrome.runtime.sendMessage({
    type: "jobxapply:applicationState", tabId: workflow.tabId, url: workflow.url, ...update
  }).catch(() => {});
}

async function syncTrackerAppToBackend(appRecord, confirmSubmission = false, expectedToken) {
  const result = await new Promise((r) => chrome.storage.local.get(["jobxapplyToken", "jobxapplyPasscode"], r));
  if (expectedToken !== undefined && result.jobxapplyToken !== expectedToken) return { ok: false, error: "Account changed" };
  const token = result.jobxapplyToken;
  if (!token) return { ok: false, error: "Not authenticated" };

  const normalized = {
    id: appRecord.id || ("app_" + Date.now().toString(36)),
    company: appRecord.company,
    role: appRecord.role,
    portal: appRecord.portal || "Web Portal",
    status: String(appRecord.status || "saved").toLowerCase(),
    date: appRecord.date || appRecord.appliedDate || new Date().toISOString().split("T")[0],
    dateApplied: appRecord.dateApplied || new Date().toLocaleDateString(),
    appliedAt: appRecord.appliedAt || Date.now(),
    url: appRecord.url || "",
    notes: appRecord.notes || "",
    salary: appRecord.salary || "",
    location: appRecord.location || "",
    snapshot: appRecord.snapshot || null
  };

  if (!normalized.company || !normalized.role) return { ok: false, error: "A company and job title are required" };
  try {
    const getRes = await authenticatedFetch(`${SYNC_API}/tracker`, {
      headers: { "Authorization": `Bearer ${token}` }
    });
    if (!getRes.ok) return { ok: false, error: "Could not read the synced tracker" };
    const data = await getRes.json();
    const apps = Array.isArray(data.applications) ? data.applications : [];
    const index = apps.findIndex(a =>
      String(a.id) === String(normalized.id) ||
      (normalized.url && a.url === normalized.url)
    );
    const editable = ["saved", "preparing", "documents generated", "autofilled"];
    if (confirmSubmission && index >= 0) {
      if (!editable.includes(String(apps[index].status).toLowerCase())) {
        return { ok: false, error: "The synced tracker already has a later status" };
      }
      apps[index] = { ...apps[index], status: "submitted" };
    } else if (index < 0) {
      apps.unshift(normalized);
    }
    if (index < 0 || confirmSubmission) {
      const postRes = await authenticatedFetch(`${SYNC_API}/tracker`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({ applications: apps, expectedRevision: data.revision })
      });
      if (!postRes.ok) {
        const errData = await postRes.json().catch(() => ({}));
        return { ok: false, error: errData.error || "Failed to sync to tracker" };
      }
    }
    return { ok: true, app: normalized };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

async function savePreparationToTracker(job, workflow, persona, host, result, expectedToken) {
  if (!job.title || !job.company || !result?.ok) return;
  const saved = await trackerStorageLock(async () => {
    const state = await chrome.storage.local.get(["jobxapplyApplications", "jobxapplyToken", "jobxapplyActiveProfileId"]);
    if (accountTransition || workflow.cancelled || !expectedToken || state.jobxapplyToken !== expectedToken ||
        (state.jobxapplyActiveProfileId && state.jobxapplyActiveProfileId !== persona)) return;
    const apps = state.jobxapplyApplications || [];
    const url = new URL(job.url);
    url.hash = "";
    const previous = apps.find(app => app.url === url.href);
    if (!previous) {
      const app = { id: "app_" + crypto.randomUUID(), company: job.company, role: job.title,
        portal: portalLabel(job.rule) || host, url: url.href, location: job.location,
        status: "preparing", appliedAt: Date.now(), snapshot: { persona, filledFields: result.filledCount } };
      await chrome.storage.local.set({ jobxapplyApplications: [app, ...apps] });
      return app;
    }
  });
  if (saved) await syncTrackerAppToBackend(saved, false, expectedToken);
}

async function prepareApplication(tab, expectedUrl, panel) {
  if (!tab?.id || !/^https?:/i.test(tab.url || "") || tab.url !== expectedUrl) throw new Error("The active application changed.");
  if (applicationWorkflows.get(tab.id)?.running) throw new Error("Autofill is already running on this tab.");
  const workflow = { id: crypto.randomUUID(), tabId: tab.id, url: tab.url, running: true };
  applicationWorkflows.set(tab.id, workflow);
  notifyApplication(workflow, { stage: "Detecting application fields" });
  let operation, result;
  try {
    const [job, state] = await Promise.all([
      inspectPage(tab),
      chrome.storage.local.get(["jobxapplyProfiles", "jobxapplyActiveProfileId", "jobxapplyProfile", "jobxapplyMaps", "jobxapplyCustomMaps", "jobxapplyToken"])
    ]);
    if (!job.form) throw new Error("Open a detected application form first.");
    const profiles = state.jobxapplyProfiles || {};
    const persona = state.jobxapplyActiveProfileId || Object.keys(profiles)[0] || "default";
    const profile = profiles[persona] || (!Object.keys(profiles).length ? state.jobxapplyProfile : null);
    if (!profile || !Object.keys(profile).length) throw new Error("Sync your Career Profile before filling.");
    notifyApplication(workflow, { stage: "Authorizing autofill" });
    operation = await authorizeAutofillRequest({ portal: job.rule.portal, portalHost: new URL(tab.url).hostname });
    if (!operation.ok) throw new Error(operation.error || "Autofill authorization is unavailable.");
    const current = await chrome.tabs.get(tab.id);
    if (current.url !== workflow.url || workflow.cancelled) throw new Error("The application or active persona changed.");
    const host = new URL(tab.url).hostname.replace(/^www\./, "");
    const parts = host.split(".");
    const domain = parts.length > 2 && ["co","com","net","org","gov","edu"].includes(parts.at(-2)) ? parts.slice(-3).join(".") : parts.slice(-2).join(".");
    const portalMap = { ...(state.jobxapplyMaps?.maps?.[job.rule.portal] || state.jobxapplyMaps?.[job.rule.portal] || PORTAL_MAPS[job.rule.portal]),
      ...state.jobxapplyCustomMaps?.[domain] };
    notifyApplication(workflow, { stage: "Reviewing application fields" });
    result = await chrome.tabs.sendMessage(tab.id, {
      type: "jobxapply:applyAutofill", profile, portalMap, expectedUrl: tab.url, workflowId: workflow.id, fillDocuments: false
    }, { frameId: 0 });

    if (workflow.cancelled) throw new Error("Autofill stopped. Review the application before continuing.");
    const sidebarOpened = await panel;
    if (workflow.cancelled) throw new Error("Autofill stopped. Review the application before continuing.");
    const outcome = { ...result, sidebarOpened };
    notifyApplication(workflow, { stage: "", outcome });
    void savePreparationToTracker(job, workflow, persona, host, result, state.jobxapplyToken).catch(() => {});
    return outcome;
  } catch (error) {
    const outcome = { ok: false, error: error.message };
    notifyApplication(workflow, { stage: "", outcome });
    return outcome;
  } finally {
    workflow.running = false;
    if (operation?.ok) void settleAutofillRequest(result?.filledCount ? "complete" : "release", operation.operationId);
    if (applicationWorkflows.size > 30) {
      const old = [...applicationWorkflows.values()].find(item => !item.running && item !== workflow);
      if (old) applicationWorkflows.delete(old.tabId);
    }
  }
}

chrome.tabs.onRemoved.addListener(id => applicationWorkflows.delete(id));
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local" || !["jobxapplyToken", "jobxapplyEmail", "jobxapplyActiveProfileId"].some(key => changes[key])) return;
  for (const workflow of applicationWorkflows.values()) {
    if (!workflow.running) continue;
    workflow.cancelled = true;
    chrome.tabs.sendMessage(workflow.tabId, { type: "jobxapply:cancelApplication", workflowId: workflow.id }, { frameId: 0 }).catch(() => {});
  }
  for (const item of applicationWorkflows.values()) if (!item.running) applicationWorkflows.delete(item.tabId);
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  // Security: reject messages from any context other than our own extension
  if (!sender || sender.id !== chrome.runtime.id) {
    console.warn("[JobXApply] Rejected message from foreign extension:", sender?.id);
    return false;
  }
  if (EXTENSION_PAGE_ONLY_TYPES.has(message?.type) && !isExtensionPageSender(sender)) {
    console.warn("[JobXApply] Rejected privileged message from content script:", message?.type, sender?.url);
    sendResponse({ ok: false, error: "Forbidden from content script" });
    return false;
  }
  if (message?.type === "jobxapply:accountWorkspaceReady" && isExtensionPageSender(sender)) {
    accountWorkspaceReady.then(() => sendResponse({ ok: !accountTransition }), () => sendResponse({ ok: false }));
    return true;
  }
  if (!accountWorkspaceOpen || accountTransition) {
    sendResponse({ ok: false, error: "The account workspace is changing. Reopen the extension." });
    return false;
  }
  if (message?.type === "jobxapply:renewDeviceSession") {
    activeDeviceToken().then(token => sendResponse({ ok: Boolean(token) }), () => sendResponse({ ok: false }));
    return true;
  }
  if (message?.type === "jobxapply:pairDevice") {
    pairDevice(message.code).then(result => {
      sendResponse(result);
      // Terminate all old extension contexts before moving any account data.
      setTimeout(() => chrome.runtime.reload(), 100);
    }, error => sendResponse({ ok: false, error: error.message }));
    return true;
  }
  if (message?.type === "jobxapply:disconnectDevice") {
    disconnectDevice().then(sendResponse, error => sendResponse({ ok: false, error: error.message }));
    return true;
  }
  if (message?.type === "jobxapply:contentSettings" && sender.tab?.id != null && sender.frameId === 0 && sender.url === sender.tab.url) {
    const host = new URL(sender.url).hostname.toLowerCase();
    storage.get(["extensionEnabled", "portalMaps"]).then(state => {
      sendResponse({ enabled: state.extensionEnabled !== false, portalMaps: Object.fromEntries(
        Object.entries(state.portalMaps || {}).filter(([domain]) => host === domain || host.endsWith("." + domain))
      ) });
    }, () => sendResponse({ enabled: true, portalMaps: {} }));
    return true;
  }
  if (message?.type === "jobxapply:prepareApplication") {
    const isPage = isExtensionPageSender(sender);
    if (!isPage && (!sender.tab?.id || sender.frameId !== 0 || sender.url !== message.expectedUrl)) return false;
    const panel = message.openPanel && sender.tab?.windowId != null && chrome.sidePanel?.open
      ? chrome.sidePanel.open({ windowId: sender.tab.windowId }).then(() => true, () => false) : Promise.resolve(false);
    const tab = isPage ? chrome.tabs.query({ active: true, currentWindow: true }).then(tabs => tabs[0]) : Promise.resolve(sender.tab);
    tab.then(item => {
      if (isPage && message.tabId !== item?.id) throw new Error("The active tab changed.");
      return prepareApplication(item, message.expectedUrl, panel);
    }).then(sendResponse, error => sendResponse({ ok: false, error: error.message }));
    return true;
  }
  if (message?.type === "jobxapply:applicationProgress") {
    const workflow = applicationWorkflows.get(sender.tab?.id);
    if (sender.frameId === 0 && workflow?.running && !workflow.cancelled && workflow.id === message.workflowId && sender.url === workflow.url) {
      const { field, status, completed } = message.update || {};
      if (typeof field === "string" && typeof status === "string") notifyApplication(workflow, {
        stage: `${status} Â· ${field.slice(0, 100)}`, completed: Number(completed) || 0
      });
    }
    return false;
  }
  if (message?.type === "jobxapply:stopApplication" && isExtensionPageSender(sender)) {
    const workflow = applicationWorkflows.get(message.tabId);
    if (workflow?.running && workflow.url === message.expectedUrl) {
      workflow.cancelled = true;
      notifyApplication(workflow, { stage: "Stopping autofill" });
      chrome.tabs.sendMessage(workflow.tabId, { type: "jobxapply:cancelApplication", workflowId: workflow.id }, { frameId: 0 }).catch(() => {});
    }
    sendResponse({ ok: true });
    return false;
  }
  if (message?.type === "jobxapply:getApplicationState" && isExtensionPageSender(sender)) {
    const workflow = applicationWorkflows.get(message.tabId);
    sendResponse(workflow?.url === message.expectedUrl && !workflow.cancelled ? workflow.update : null);
    return false;
  }
  if (message?.type === "jobxapply:getPortalRule") {
    const rule = getPortalRule(message.url || sender?.url || "");
    sendResponse({ rule });
    return true;
  }
  if (message?.type === "jobxapply:refreshEntitlement") {
    fetchAuthoritativeEntitlement().then((ent) => sendResponse({ ok: true, entitlement: ent }));
    return true;
  }
  if (message?.type === "jobxapply:getEntitlement") {
    chrome.storage.local.get(["jobxapplyEntitlement"], async (res) => {
      const cached = res.jobxapplyEntitlement;
      const isStale = !cached || !cached.fetchedAt || (Date.now() - Number(cached.fetchedAt) > 15 * 60 * 1000);
      if (isStale || message.force) {
        const fresh = await fetchAuthoritativeEntitlement();
        sendResponse({ ok: true, entitlement: fresh });
      } else {
        sendResponse({ ok: true, entitlement: resolveEffectiveCachedEntitlement(cached) });
      }
    });
    return true;
  }
  if (message?.type === "jobxapply:generateTargetedResume") {
    const allowedPage = ["popup.html", "sidepanel.html"].some(page => sender.url === chrome.runtime.getURL(page));
    if (!allowedPage) {
      sendResponse({ ok: false, error: "Resume generation is available from the extension popup or side panel." });
      return false;
    }
    (async () => {
      try {
        const { jobxapplyToken } = await chrome.storage.local.get(["jobxapplyToken"]);
        if (!jobxapplyToken) return sendResponse({ ok: false, error: "Sign in to JobXApply first." });
        const role = typeof message.role === "string" ? message.role.trim().slice(0, 100) : "";
        const payload = role || message.baseline === true
          ? { format: "pdf", templateId: message.templateId, ...(role ? { targetRole: role } : {}) }
          : { mode: "targeted", format: "pdf", templateId: message.templateId, jdText: message.jdText, operationId: message.operationId };
        const response = await authenticatedFetch(`${SYNC_API}/resume/generate`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "Authorization": `Bearer ${jobxapplyToken}` },
          body: JSON.stringify(payload)
        });
        if (!response.ok) {
          const error = await response.json().catch(() => ({}));
          return sendResponse({ ok: false, error: error.error || "Resume generation failed." });
        }
        const bytes = new Uint8Array(await response.arrayBuffer());
        const segments = [];
        for (let offset = 0; offset < bytes.length; offset += 8192) {
          segments.push(String.fromCharCode(...bytes.subarray(offset, offset + 8192)));
        }
        const disposition = response.headers.get("Content-Disposition") || "";
        sendResponse({ ok: true, fileData: btoa(segments.join("")), fileName: disposition.match(/filename="([^"]+)"/)?.[1] || "Resume.pdf" });
      } catch {
        sendResponse({ ok: false, error: "The resume service is unavailable. Try again." });
      }
    })();
    return true;
  }
  if (message?.type === "jobxapply:authorizeUsage") {
    chrome.storage.local.get(["jobxapplyToken"], async (res) => {
      if (!res.jobxapplyToken) {
        sendResponse({ ok: false, code: "AUTH_REQUIRED", error: "Please sign in to JobXApply first." });
        return;
      }
      try {
        const resp = await authenticatedFetch(`${SYNC_API}/usage/authorize`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "Authorization": `Bearer ${res.jobxapplyToken}` },
          body: JSON.stringify({
            metricKey: message.metricKey,
            operationId: message.operationId || `ext_${message.metricKey}_${Date.now()}`,
            metadata: message.metadata || {}
          })
        });
        const data = await resp.json().catch(() => ({}));
        sendResponse(resp.ok ? data : { ok: false, ...data });
      } catch (e) {
        sendResponse({ ok: true, offlineFallback: true });
      }
    });
    return true;
  }

  if (message?.type === "jobxapply:completeUsage" || message?.type === "jobxapply:releaseUsage") {
    const endpoint = message.type === "jobxapply:completeUsage" ? "/usage/complete" : "/usage/release";
    chrome.storage.local.get(["jobxapplyToken"], async (res) => {
      if (!res.jobxapplyToken || !message.operationId) { sendResponse({ ok: false }); return; }
      try {
        const resp = await authenticatedFetch(`${SYNC_API}${endpoint}`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "Authorization": `Bearer ${res.jobxapplyToken}` },
          body: JSON.stringify({ operationId: message.operationId })
        });
        const data = await resp.json().catch(() => ({}));
        sendResponse(data);
      } catch (e) { sendResponse({ ok: false }); }
    });
    return true;
  }

  if (message?.type === "jobxapply:authorizeAutofill") {
    authorizeAutofillRequest({
      portal: message.portal,
      portalHost: message.portalHost,
      operationId: message.operationId
    }).then(sendResponse);
    return true;
  }
  if (message?.type === "jobxapply:completeAutofill") {
    settleAutofillRequest("complete", message.operationId).then(sendResponse);
    return true;
  }
  if (message?.type === "jobxapply:releaseAutofill") {
    settleAutofillRequest("release", message.operationId).then(sendResponse);
    return true;
  }
  if (message?.type === "jobxapply:openUpgrade") {
    const fallbackUpgradeUrl = "https://jobxapply.netlify.app/pricing.html?source=extension";
    let targetUrl = fallbackUpgradeUrl;
    if (typeof message.url === "string" && message.url.trim()) {
      try {
        const parsed = new URL(message.url.trim());
        if (parsed.protocol === "https:" && parsed.origin === "https://jobxapply.netlify.app" && !parsed.username && !parsed.password) {
          targetUrl = parsed.href;
        }
      } catch (_) {}
    }
    chrome.tabs.create({ url: targetUrl });
    sendResponse({ ok: true });
    return true;
  }
  if (message?.type === "jobxapply:getPortalMap") {
    const rule = getPortalRule(message.url || sender?.url || "");
    chrome.storage.local.get(["jobxapplyMaps", "jobxapplyCustomMaps"], (result) => {
      const cached = result.jobxapplyMaps || null;
      let map = {};
      if (cached && cached.maps && cached.maps[rule.portal]) {
        map = { ...cached.maps[rule.portal] };
      } else if (cached && cached[rule.portal]) {
        map = { ...cached[rule.portal] };
      } else {
        map = { ...(PORTAL_MAPS[rule.portal] || {}) };
      }
      
      const customMaps = result.jobxapplyCustomMaps || {};
      try {
        const hostname = new URL(message.url || sender?.url || "").hostname;
        const domain = getBaseDomain(hostname);
        if (customMaps[domain]) {
          map = { ...map, ...customMaps[domain] };
        }
      } catch (e) {
        console.error("Failed to parse URL domain for custom maps:", e);
      }
      sendResponse({ map });
    });
    return true;
  }
  if (message?.type === "jobxapply:saveCustomMap") {
    const { domain, field, selector } = message;
    if (typeof domain !== "string" || typeof field !== "string" ||
        typeof selector !== "string" || !selector.trim() || selector.length > 256 ||
        [domain, field].some(key => ["__proto__", "constructor", "prototype"].includes(key)) ||
        !isAuthorizedCustomMapSender(sender, domain)) {
      sendResponse({ ok: false, error: "Invalid custom map entry" });
      return false;
    }
    chrome.storage.local.get(["jobxapplyCustomMaps"], (result) => {
      const customMaps = result.jobxapplyCustomMaps || {};
      if (!customMaps[domain]) {
        customMaps[domain] = {};
      }
      customMaps[domain][field] = selector;
      chrome.storage.local.set({ jobxapplyCustomMaps: customMaps }, () => {
        sendResponse({ ok: true });
      });
    });
    return true;
  }
  if (message?.type === "jobxapply:deleteCustomMap") {
    const { domain, field } = message;
    if (typeof domain !== "string" ||
        [domain, field].some(key => ["__proto__", "constructor", "prototype"].includes(key))) {
      sendResponse({ ok: false, error: "Invalid custom map entry" });
      return false;
    }
    chrome.storage.local.get(["jobxapplyCustomMaps"], (result) => {
      const customMaps = result.jobxapplyCustomMaps || {};
      if (customMaps[domain]) {
        if (field) {
          delete customMaps[domain][field];
        } else {
          delete customMaps[domain];
        }
        chrome.storage.local.set({ jobxapplyCustomMaps: customMaps }, () => {
          sendResponse({ ok: true });
        });
      } else {
        sendResponse({ ok: true });
      }
    });
    return true;
  }
  if (message?.type === "jobxapply:captureTab") {
    chrome.tabs.captureVisibleTab(null, { format: "png" }, (dataUrl) => {
      if (chrome.runtime.lastError) {
        sendResponse({ ok: false, error: chrome.runtime.lastError.message });
      } else {
        sendResponse({ ok: true, dataUrl });
      }
    });
    return true;
  }

  if (message?.type === "jobxapply:syncTrackerApp") {
    const confirmSubmission = message.confirmSubmission === true &&
      sender.url === chrome.runtime.getURL("sidepanel.html") && message.app?.status === "submitted";
    syncTrackerAppToBackend(message.app || {}, confirmSubmission).then(sendResponse);
    return true;
  }

  if (message?.type === "jobxapply:logApplication") {
    const { company, role, portal, snapshot } = message;
    syncTrackerAppToBackend({
      id: Date.now(),
      company,
      role,
      portal: portal || "Direct",
      status: "saved",
      date: new Date().toISOString().split("T")[0],
      dateApplied: new Date().toLocaleDateString(),
      followUp: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toLocaleDateString(),
      snapshot: snapshot || null
    }).then(sendResponse);
    return true;
  }
  if (message?.type === "jobxapply:getProfile") {
    (async () => {
      const result = await chrome.storage.local.get(PROFILE_KEYS);
      const id = result.jobxapplyActiveProfileId || "default";
      const profile = result.jobxapplyProfiles?.[id] || result.jobxapplyProfile || {};
      if (!message.force && Object.keys(profile).length) {
        return { ok: true, profile, profiles: result.jobxapplyProfiles, activeProfileId: id, state: result.jobxapplyState };
      }
      return syncProfileFromServer({ preview: Boolean(message.preview), passcode: message.passcode });
    })().then(sendResponse, error => sendResponse({ ok: false, error: error.message }));
    return true;
  }
  if (message?.type === "jobxapply:applyProfilePull") {
    applyProfilePull(message).then(sendResponse, error => sendResponse({ ok: false, error: error.message }));
    return true;
  }
  if (message?.type === "jobxapply:setProfile") {
    pushProfileToServer(message).then(sendResponse, error => sendResponse({ ok: false, error: error.message }));
    return true;
  }
  if (message?.type === "jobxapply:reportMapIssue") {
    const payload = { report: message.report || {}, origin: "extension" };
    fetch(`${SYNC_API}/report`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload.report || payload)
    })
      .then((res) => res.json())
      .then((result) => {
        sendResponse({ ok: true, result });
      })
      .catch((err) => {
        sendResponse({ ok: false, error: err.message });
      });
    return true;
  }
  if (message?.type === "jobxapply:syncToWebTab") {
    (async () => {
      const state = await storage.get(["jobxapplyProfile", "jobxapplyProfiles", "jobxapplyActiveProfileId", "jobxapplyAccountId"]);
      const profile = state.jobxapplyProfiles?.[state.jobxapplyActiveProfileId] || state.jobxapplyProfile || {};
      const tabs = await chrome.tabs.query({ url: "https://jobxapply.netlify.app/*" });
      for (const tab of tabs) {
        try {
          const [{ result: token } = {}] = await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            func: () => location.origin === "https://jobxapply.netlify.app" && !sessionStorage.getItem("jxa_logged_out")
              ? localStorage.getItem("jxa_token") : null
          });
          if (!token || await verifyWebsiteAccount(token) !== state.jobxapplyAccountId || accountTransition) continue;
          const [{ result: delivered } = {}] = await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            args: [token, profile],
            func: (expected, data) => {
              if (location.origin !== "https://jobxapply.netlify.app" || sessionStorage.getItem("jxa_logged_out") ||
                  localStorage.getItem("jxa_token") !== expected) return false;
              window.dispatchEvent(new CustomEvent("jobxapply:populateWebProfile", { detail: { profile: data } }));
              return true;
            }
          });
          if (delivered) return { ok: true };
        } catch {
          // The tab can close or navigate while verifying its account.
        }
      }
      return { ok: false, error: "Open JobXApply with the same Google account to sync." };
    })().then(sendResponse, () => sendResponse({ ok: false, error: "Profile sync is unavailable." }));
    return true;
  }
  if (message?.type === "jobxapply:openSidePanel") {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const tab = tabs[0];
      if (tab?.windowId && chrome.sidePanel && chrome.sidePanel.open) {
        chrome.sidePanel.open({ windowId: tab.windowId })
          .then(() => sendResponse({ ok: true }))
          .catch((err) => sendResponse({ ok: false, error: err.message }));
      } else {
        // Fallback for browsers or tabs where sidePanel.open is not supported
        chrome.tabs.create({ url: chrome.runtime.getURL("sidepanel.html") }, (newTab) => {
          sendResponse({ ok: true, tabId: newTab?.id });
        });
      }
    });
    return true;
  }
});

// â”€â”€ Context Menus for 1-Click Operations â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
chrome.runtime.onInstalled.addListener(() => {
  if (chrome.contextMenus) {
    chrome.contextMenus.removeAll(() => {
      chrome.contextMenus.create({
        id: "jxa_autofill",
        title: "âš¡ Autofill Application with JobXApply",
        contexts: ["page", "editable"]
      });
      chrome.contextMenus.create({
        id: "jxa_track",
        title: "ðŸ“Œ Track this Job in Application Tracker",
        contexts: ["page"]
      });
      chrome.contextMenus.create({
        id: "jxa_open_panel",
        title: "ðŸš€ Open JobXApply Side Panel",
        contexts: ["action", "page"]
      });
    });
  }
});

if (chrome.contextMenus && chrome.contextMenus.onClicked) {
  chrome.contextMenus.onClicked.addListener(async (info, tab) => {
    await accountWorkspaceReady.catch(() => {});
    if (!accountWorkspaceOpen || accountTransition || !tab || !tab.id) return;
    if (info.menuItemId === "jxa_autofill") {
      try { await prepareApplication(tab, tab.url, Promise.resolve(false)); } catch (_) {}
    } else if (info.menuItemId === "jxa_track") {
      try {
        const job = await inspectPage(tab);
        if (!job.title || !job.company) return;
        const { jobxapplyApplications: apps = [] } = await chrome.storage.local.get("jobxapplyApplications");
        if (apps.some(app => app.url === job.url)) return;
        const app = {
          id: "app_" + crypto.randomUUID(),
          company: job.company,
          role: job.title,
          portal: portalLabel(job.rule) || new URL(job.url).hostname,
          status: "saved",
          appliedAt: Date.now(),
          url: job.url,
          location: job.location
        };
        await chrome.storage.local.set({ jobxapplyApplications: [app, ...apps] });
        await syncTrackerAppToBackend(app);
      } catch (_) {}
    } else if (info.menuItemId === "jxa_open_panel") {
      if (chrome.sidePanel && chrome.sidePanel.open) {
        chrome.sidePanel.open({ windowId: tab.windowId }).catch(() => {
          chrome.tabs.create({ url: chrome.runtime.getURL("sidepanel.html") });
        });
      } else {
        chrome.tabs.create({ url: chrome.runtime.getURL("sidepanel.html") });
      }
    }
  });
}
