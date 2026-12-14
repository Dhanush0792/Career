import { getPortalRule, PORTAL_MAPS, generatePasscodeHash, decryptProfileData, encryptProfileData, isAuthorizedAppOriginUrl } from "./shared.js";
import { MOCK_PROFILE_DATA } from "./mock-profile-data.js";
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

async function fetchAuthoritativeEntitlement() {
  return new Promise((resolve) => {
    chrome.storage.local.get(["jobxapplyToken", "jobxapplyEntitlement"], async (res) => {
      const token = res.jobxapplyToken || "";
      if (!token) {
        const freeEnt = { tier: "free", planId: "free", status: "unauthenticated", expiresAt: null, daysRemaining: 0, fetchedAt: Date.now() };
        chrome.storage.local.set({ jobxapplyEntitlement: freeEnt });
        return resolve(freeEnt);
      }
      try {
        const resp = await fetch(`${SYNC_API}/subscription`, {
          headers: { "Authorization": `Bearer ${token}` },
          cache: "no-store"
        });
        if (!resp.ok) {
          return resolve(resolveEffectiveCachedEntitlement(res.jobxapplyEntitlement));
        }
        const data = await resp.json();
        const sub = data.subscription || {};
        const ent = {
          tier: data.tier === "pro" ? "pro" : "free",
          planId: sub.planId || (data.tier === "pro" ? "pro" : "free"),
          status: sub.status || (data.tier === "pro" ? "active" : "inactive"),
          environment: sub.environment || "live",
          expiresAt: sub.expiresAt || null,
          daysRemaining: typeof sub.daysRemaining === "number" ? sub.daysRemaining : 0,
          usage: data.usage || null,
          fetchedAt: Date.now()
        };
        // Invalidate/replace cache whenever environment or entitlement changes
        chrome.storage.local.set({ jobxapplyEntitlement: ent });
        resolve(ent);
      } catch (e) {
        resolve(resolveEffectiveCachedEntitlement(res.jobxapplyEntitlement));
      }
    });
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

async function authenticatedFetch(url, options = {}) {
  return new Promise((resolve, reject) => {
    chrome.storage.local.get(["jobxapplyToken", "jobxapplyPasscode"], async (result) => {
      const token = result.jobxapplyToken || "";
      const passcode = result.jobxapplyPasscode || "";
      const passcodeHash = passcode ? await generatePasscodeHash(passcode) : "";
      
      if (!options.headers) options.headers = {};
      
      // Prioritize JWT token if present
      if (token) {
        options.headers["Authorization"] = `Bearer ${token}`;
      } else if (passcodeHash) {
        options.headers["Authorization"] = `Bearer ${passcodeHash}`;
      }
      
      try {
        let res = await fetch(url, options);
        // If JWT token expired or invalid, fall back to passcodeHash
        if ((res.status === 401 || res.status === 403) && token && passcodeHash) {
          console.warn("[JobXApply] Token unauthorized, falling back to passcode hash...");
          chrome.storage.local.remove(["jobxapplyToken"]);
          options.headers["Authorization"] = `Bearer ${passcodeHash}`;
          res = await fetch(url, options);
        }
        resolve(res);
      } catch (e) {
        reject(e);
      }
    });
  });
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
  chrome.storage.local.get(["careerhubProfiles", "careerhubActiveProfileId", "careerhubProfile", "careerhubState", "careerhubPasscode", "careerhubMaps"], (result) => {
    const migration = {};
    if (result.careerhubProfiles && !result.jobxapplyProfiles) migration.jobxapplyProfiles = result.careerhubProfiles;
    if (result.careerhubActiveProfileId && !result.jobxapplyActiveProfileId) migration.jobxapplyActiveProfileId = result.careerhubActiveProfileId;
    if (result.careerhubProfile && !result.jobxapplyProfile) migration.jobxapplyProfile = result.careerhubProfile;
    if (result.careerhubState && !result.jobxapplyState) migration.jobxapplyState = result.careerhubState;
    if (result.careerhubPasscode && !result.jobxapplyPasscode) migration.jobxapplyPasscode = result.careerhubPasscode;
    if (result.careerhubMaps && !result.jobxapplyMaps) migration.jobxapplyMaps = result.careerhubMaps;
    if (Object.keys(migration).length > 0) {
      chrome.storage.local.set(migration);
    }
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

// Handle install / update: purge any fake mock test profile (Alex Morgan)
chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.get(["jobxapplyProfiles", "jobxapplyProfile"], (result) => {
    const existing = result.jobxapplyProfile || {};
    // If stored profile is fake mock data, clear it so real user profile can sync cleanly
    const isMock = existing.fullName === "Alex R. Morgan" || existing.fullName === "Alex Morgan" || existing.email === "alex.morgan.dev@gmail.com" || existing.edu10_school === "Westfield High School";
    if (isMock) {
      chrome.storage.local.remove(["jobxapplyProfile", "jobxapplyProfiles", "jobxapplyActiveProfileId"]);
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

async function syncProfileFromServer(passcode, callback = () => {}) {
  try {
    const res = await authenticatedFetch(`${SYNC_API}/profile`);
    if (!res.ok) {
      callback({ ok: false, error: `Server returned status ${res.status}` });
      return { ok: false, error: `Server returned status ${res.status}` };
    }
    const state = await res.json();
    
    let profiles = state.profiles || {};
    let activeProfileId = state.activeProfileId || "default";

    if (Object.keys(profiles).length && passcode) {
      profiles = await decryptAllProfiles(profiles, passcode);
    } else if (!Object.keys(profiles).length && state.profile) {
      let decryptedProfile = state.profile;
      if (state.profile.encryptedBlob && passcode) {
        try {
          decryptedProfile = await decryptProfileData(state.profile, passcode);
        } catch (e) {
          console.error("Failed to decrypt legacy get:", e);
        }
      }
      profiles = { "default": decryptedProfile };
      activeProfileId = "default";
    }

    const activeProfile = profiles[activeProfileId] || {};
    const decryptedState = { ...state, profiles };
    
    return new Promise((resolve) => {
      chrome.storage.local.set({
        jobxapplyState: decryptedState,
        jobxapplyProfiles: profiles,
        jobxapplyActiveProfileId: activeProfileId,
        jobxapplyProfile: activeProfile
      }, () => {
        // Notify other parts of extension if they are listening
        chrome.runtime.sendMessage({ type: "jobxapply:profileUpdated" }).catch(() => {});
        const result = { ok: true, profile: activeProfile, profiles, activeProfileId, state: decryptedState };
        callback(result);
        resolve(result);
      });
    });
  } catch (err) {
    console.error("Error syncing profile from server:", err);
    const result = { ok: false, error: err.message };
    callback(result);
    return result;
  }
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
        const resp = await fetch(`${SYNC_API}/usage/autofill/authorize`, {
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
        await fetch(`${SYNC_API}/usage/autofill/${endpoint}`, {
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
  if (sender.tab) return false;
  const extOrigin = `chrome-extension://${chrome.runtime.id}/`;
  return typeof sender.url === "string" && sender.url.startsWith(extOrigin);
}

const EXTENSION_PAGE_ONLY_TYPES = new Set([
  "jobxapply:saveAuth",
  "jobxapply:setProfile",
  "jobxapply:setActiveProfile",
  "jobxapply:loadMockProfile",
  "jobxapply:syncToWebTab",
  "jobxapply:refreshEntitlement",
  "jobxapply:captureTab",
  "jobxapply:logApplication",
  "jobxapply:deleteCustomMap",
  "jobxapply:reportMapIssue",
  "jobxapply:openUpgrade"
]);

function handleSaveAuth(token, email, sendResponse) {
  const cleanToken = typeof token === "string" ? token.trim() : "";
  const cleanEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
  chrome.storage.local.get(["jobxapplyEmail"], (existing) => {
    const prevEmail = typeof existing?.jobxapplyEmail === "string" ? existing.jobxapplyEmail.trim().toLowerCase() : "";
    const isLogout = !cleanToken;
    const isAccountSwitch = Boolean(prevEmail && cleanEmail && prevEmail !== cleanEmail);

    const finalize = () => {
      chrome.storage.local.set({
        jobxapplyToken: cleanToken,
        jobxapplyEmail: typeof email === "string" ? email : "",
        jobxapplyProfile: {},
        jobxapplyProfiles: {},
        jobxapplyState: null
      }, () => {
        if (cleanToken) {
          fetchAuthoritativeEntitlement().catch(() => {});
          syncProfileFromServer("").catch((err) => {
            console.error("Auto-sync profile failed after saveAuth:", err);
          });
        }
        sendResponse({ ok: true });
      });
    };

    if (isLogout || isAccountSwitch) {
      chrome.storage.local.remove([
        "jobxapplyApplications",
        "jobxapplyPasscode",
        "jobxapplyEntitlement",
        "jobxapplyCustomMaps",
        "jobxapplyActiveProfileId"
      ], finalize);
    } else {
      finalize();
    }
  });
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
  if (message.type === "jobxapply:ping") {
    sendResponse({ ok: true, active: true, version: chrome.runtime.getManifest()?.version || "1.0.0" });
    return false;
  }
  if (message.type === "jobxapply:saveAuth") {
    handleSaveAuth(message.token, message.email, sendResponse);
    return true;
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
    (async () => {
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
    })().then(sendResponse, error => sendResponse({ ok: false, error: error.message }));
    return true;
  }
  if (message.type === "jobxapply:saveWebProfileToExtension") {
    const incoming = message.profile;
    if (!incoming || typeof incoming !== "object") {
      sendResponse({ ok: false, error: "Invalid profile" });
      return false;
    }
    chrome.storage.local.get(["jobxapplyProfiles", "jobxapplyActiveProfileId", "jobxapplyState"], (res) => {
      const activeId = typeof message.activeProfileId === "string" && /^[A-Za-z0-9_-]{1,120}$/.test(message.activeProfileId)
        ? message.activeProfileId : res.jobxapplyActiveProfileId || "default";
      if (["__proto__", "constructor", "prototype"].includes(activeId)) {
        sendResponse({ ok: false, error: "Invalid persona" });
        return;
      }
      const version = Number(message.version);
      const knownVersion = Number(res.jobxapplyState?.version || 0);
      if (Number.isFinite(version) && version < knownVersion) {
        sendResponse({ ok: false, error: "Outdated profile" });
        return;
      }
      const profiles = { ...(res.jobxapplyProfiles || {}), [activeId]: incoming };
      const state = { ...(res.jobxapplyState || {}), profiles, activeProfileId: activeId,
        ...(Number.isSafeInteger(version) && version >= 0 ? { version } : {}) };
      chrome.storage.local.set({ jobxapplyProfile: incoming, jobxapplyProfiles: profiles, jobxapplyActiveProfileId: activeId, jobxapplyState: state }, () => {
        sendResponse({ ok: true });
      });
    });
    return true;
  }
  sendResponse({ ok: false, error: "Unsupported external message type" });
  return false;
});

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
  let token = result.jobxapplyToken || "";
  if (!token && result.jobxapplyPasscode) {
    token = await generatePasscodeHash(result.jobxapplyPasscode);
  }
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
    const getRes = await fetch(`${SYNC_API}/tracker`, {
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
      const postRes = await fetch(`${SYNC_API}/tracker`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({ applications: apps })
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
  if (job.title && job.company && result?.ok) {
    const state = await chrome.storage.local.get(["jobxapplyApplications", "jobxapplyToken", "jobxapplyActiveProfileId"]);
    if (workflow.cancelled || !expectedToken || state.jobxapplyToken !== expectedToken ||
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
      await syncTrackerAppToBackend(app, false, expectedToken);
    }
  }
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
        stage: `${status} · ${field.slice(0, 100)}`, completed: Number(completed) || 0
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
  if (message?.type === "jobxapply:saveAuth") {
    handleSaveAuth(message.token, message.email, sendResponse);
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
        const response = await fetch(`${SYNC_API}/resume/generate`, {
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
        const resp = await fetch(`${SYNC_API}/usage/authorize`, {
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
        const resp = await fetch(`${SYNC_API}${endpoint}`, {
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
    chrome.storage.local.get(["jobxapplyState", "jobxapplyProfiles", "jobxapplyActiveProfileId", "jobxapplyProfile", "jobxapplyPasscode"], (result) => {
      const passcode = result.jobxapplyPasscode || "";
      
      // If we already have cached REAL profiles and not forcing refresh, return them immediately
      const activeProfile = result.jobxapplyProfiles?.[result.jobxapplyActiveProfileId] || result.jobxapplyProfile || {};
      const isMock = activeProfile.fullName === "Alex R. Morgan" || activeProfile.email === "alex.morgan.dev@gmail.com";
      if (!message.force && !isMock && result.jobxapplyProfiles && Object.keys(result.jobxapplyProfiles).length) {
        sendResponse({ 
          profile: activeProfile, 
          profiles: result.jobxapplyProfiles,
          activeProfileId: result.jobxapplyActiveProfileId,
          state: result.jobxapplyState || null 
        });
        
        syncProfileFromServer(passcode).catch(() => {});
        return;
      }

      // No cache, sync from server and respond
      syncProfileFromServer(passcode, (syncRes) => {
        if (syncRes.ok) {
          sendResponse({
            profile: syncRes.profile,
            profiles: syncRes.profiles,
            activeProfileId: syncRes.activeProfileId,
            state: syncRes.state
          });
        } else {
          sendResponse({ profile: {}, error: syncRes.error });
        }
      }).catch(() => {
        sendResponse({ profile: {} });
      });
    });
    return true;
  }
  if (message?.type === "jobxapply:setProfile") {
    chrome.storage.local.get(["jobxapplyState", "jobxapplyPasscode", "jobxapplyActiveProfileId"], async (result) => {
      const knownVersion = Number(result.jobxapplyState?.version || 0);
      const passcode = result.jobxapplyPasscode || "";
      
      let payloadProfiles = message.profiles;
      let activeProfileId = message.activeProfileId || "default";

      if (!payloadProfiles && message.profile) {
        try {
          const response = await authenticatedFetch(`${SYNC_API}/profile`);
          if (!response.ok) throw new Error("Cloud profile could not be read.");
          const server = await response.json();
          if (Number(server.version || 0) !== knownVersion) {
            sendResponse({ ok: false, conflict: true, error: "Refresh the cloud profile before applying local edits." });
            return;
          }
          const profiles = server.profiles || (server.profile ? { default: server.profile } : {});
          activeProfileId = result.jobxapplyActiveProfileId || server.activeProfileId || "default";
          const stored = profiles[activeProfileId] || {};
          const previous = stored.encryptedBlob ? await decryptProfileData(stored, passcode) : stored;
          const incoming = message.profile.encryptedBlob ? await decryptProfileData(message.profile, passcode) : message.profile;
          const merged = { ...previous, ...incoming, id: activeProfileId };
          payloadProfiles = { ...profiles, [activeProfileId]: passcode ? await encryptProfileData(merged, passcode) : merged };
        } catch (_) {
          sendResponse({ ok: false, error: "Cloud changes could not be verified. Local edits were kept." });
          return;
        }
      }

      const payload = { 
        profiles: payloadProfiles, 
        activeProfileId: activeProfileId,
        passcodeHash: message.passcodeHash || "", 
        origin: "extension", 
        version: knownVersion,
        expectedVersion: knownVersion
      };
      
      const headers = { "Content-Type": "application/json" };
      if (message.passcodeHash) {
        headers["Authorization"] = `Bearer ${message.passcodeHash}`;
      }
      
      authenticatedFetch(`${SYNC_API}/profile`, {
        method: "POST",
        headers: headers,
        body: JSON.stringify(payload)
      })
        .then(async (res) => {
          const resultJson = await res.json().catch(() => ({}));
          if (!res.ok) {
            if (res.status === 409 && resultJson?.current) {
              let currentProfiles = resultJson.current.profiles || {};
              if (passcode) {
                currentProfiles = await decryptAllProfiles(currentProfiles, passcode);
              }
              const decryptedCurrent = {
                ...resultJson.current,
                profiles: currentProfiles
              };
              const activeProfile = currentProfiles[decryptedCurrent.activeProfileId] || {};
              chrome.storage.local.set({ 
                jobxapplyState: decryptedCurrent, 
                jobxapplyProfiles: currentProfiles,
                jobxapplyActiveProfileId: decryptedCurrent.activeProfileId,
                jobxapplyProfile: activeProfile
              }, () => {
                sendResponse({ ok: false, conflict: true, current: decryptedCurrent });
              });
              return;
            }
            chrome.storage.local.set({ jobxapplyProfiles: payloadProfiles }, () => {
              sendResponse({ ok: false, error: resultJson.error || null, errors: resultJson.errors || null });
            });
            return;
          }
          
          chrome.storage.local.get(["jobxapplyPasscode"], async (storageResult) => {
            const pc = storageResult.jobxapplyPasscode || "";
            let serverProfiles = resultJson.state?.profiles || payloadProfiles;
            let serverActiveId = resultJson.state?.activeProfileId || activeProfileId;
            if (pc) {
              serverProfiles = await decryptAllProfiles(serverProfiles, pc);
            }
            const activeProfile = serverProfiles[serverActiveId] || {};
            const decryptedState = {
              ...resultJson.state,
              profiles: serverProfiles
            };
            chrome.storage.local.set({ 
              jobxapplyState: decryptedState, 
              jobxapplyProfiles: serverProfiles,
              jobxapplyActiveProfileId: serverActiveId,
              jobxapplyProfile: activeProfile
            }, () => {
              sendResponse({ ok: true, state: decryptedState });
            });
          });
        })
        .catch((error) => {
          chrome.storage.local.set({ jobxapplyProfiles: payloadProfiles }, () => {
            sendResponse({ ok: false, error: error.message });
          });
        });
    });
    return true;
  }
  if (message?.type === "jobxapply:setActiveProfile") {
    const newActiveId = message.activeProfileId;
    chrome.storage.local.get(["jobxapplyProfiles", "jobxapplyPasscode", "jobxapplyState"], (result) => {
      const profiles = result.jobxapplyProfiles || {};
      if (!profiles[newActiveId]) {
        sendResponse({ ok: false, error: `Profile '${newActiveId}' does not exist` });
        return;
      }
      
      const activeProfile = profiles[newActiveId];
      chrome.storage.local.set({
        jobxapplyActiveProfileId: newActiveId,
        jobxapplyProfile: activeProfile
      }, async () => {
        const passcode = result.jobxapplyPasscode || "";
        const passcodeHash = passcode ? await generatePasscodeHash(passcode) : "";
        
        try {
          const encryptedProfiles = {};
          for (const key of Object.keys(profiles)) {
            const p = profiles[key];
            if (passcode) {
              encryptedProfiles[key] = await encryptProfileData(p, passcode);
            } else {
              encryptedProfiles[key] = p;
            }
          }
          
          const knownVersion = result.jobxapplyState?.version || 0;
          const payload = {
            profiles: encryptedProfiles,
            activeProfileId: newActiveId,
            passcodeHash: passcodeHash,
            origin: "extension",
            version: knownVersion
          };
          
          const headers = { "Content-Type": "application/json" };
          if (passcodeHash) {
            headers["Authorization"] = `Bearer ${passcodeHash}`;
          }
          
          const res = await fetch(`${SYNC_API}/profile`, {
            method: "POST",
            headers,
            body: JSON.stringify(payload)
          });
          const resultJson = await res.json();
          if (res.ok && resultJson.ok) {
            const decryptedState = { ...resultJson.state, profiles };
            chrome.storage.local.set({ jobxapplyState: decryptedState });
            sendResponse({ ok: true, activeProfileId: newActiveId });
          } else {
            sendResponse({ ok: false, error: resultJson.error || "Sync failed" });
          }
        } catch (e) {
          sendResponse({ ok: false, error: e.message });
        }
      });
    });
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
  if (message?.type === "jobxapply:loadMockProfile") {
    const mockProfile = { ...MOCK_PROFILE_DATA };
    chrome.storage.local.set({
      jobxapplyActiveProfileId: "default",
      jobxapplyProfile: mockProfile,
      jobxapplyProfiles: {
        "default": mockProfile
      }
    }, () => {
      chrome.runtime.sendMessage({ type: "jobxapply:profileUpdated" }).catch(() => {});
      sendResponse({ ok: true, profile: mockProfile });
    });
    return true;
  }
  if (message?.type === "jobxapply:syncToWebTab") {
    chrome.storage.local.get(["jobxapplyProfile", "jobxapplyProfiles", "jobxapplyActiveProfileId"], async (res) => {
      let profile = res.jobxapplyProfiles?.[res.jobxapplyActiveProfileId] || res.jobxapplyProfile || {};
      try {
        const tabs = await chrome.tabs.query({});
        let targetTab = null;
        for (const tab of tabs) {
          if (!tab.url) continue;
          if (isAuthorizedAppOriginUrl(tab.url)) {
            targetTab = tab;
            break;
          }
        }
        if (targetTab?.id) {
          chrome.tabs.sendMessage(targetTab.id, {
            type: "jobxapply:receiveProfileFromExtension",
            profile: profile
          }, (tabRes) => {
            if (chrome.runtime.lastError) {
              sendResponse({ ok: false, error: chrome.runtime.lastError.message });
            } else {
              sendResponse({ ok: true, profile, webRes: tabRes });
            }
          });
        } else {
          sendResponse({ ok: false, error: "No JobXApply profile tab found open. Open Profile Setup on the website first." });
        }
      } catch (err) {
        sendResponse({ ok: false, error: err.message });
      }
    });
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

// ── Context Menus for 1-Click Operations ────────────────────────────────────
chrome.runtime.onInstalled.addListener(() => {
  if (chrome.contextMenus) {
    chrome.contextMenus.removeAll(() => {
      chrome.contextMenus.create({
        id: "jxa_autofill",
        title: "⚡ Autofill Application with JobXApply",
        contexts: ["page", "editable"]
      });
      chrome.contextMenus.create({
        id: "jxa_track",
        title: "📌 Track this Job in Application Tracker",
        contexts: ["page"]
      });
      chrome.contextMenus.create({
        id: "jxa_open_panel",
        title: "🚀 Open JobXApply Side Panel",
        contexts: ["action", "page"]
      });
    });
  }
});

if (chrome.contextMenus && chrome.contextMenus.onClicked) {
  chrome.contextMenus.onClicked.addListener(async (info, tab) => {
    if (!tab || !tab.id) return;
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
