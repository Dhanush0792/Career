import { waitForAccountWorkspace } from "./account-workspace.js";
import { encryptProfileData, decryptProfileData } from "./shared.js";

import { PROFILE_KEYS, profileStorageLock, sameWorkspace, profileEditMarker } from "./profile-sync-storage.js";

await waitForAccountWorkspace();
const editorWorkspace = await chrome.storage.local.get(PROFILE_KEYS);
const editorPersona = editorWorkspace.jobxapplyActiveProfileId || "default";
let editSequence = 0;
let pullSequence = 0;
let baseline = "";
let cloudConflict = null;

function editorStamp() {
  return JSON.stringify([readFields(), document.getElementById("syncPasscode")?.value || ""]);
}

async function editorIsCurrent() {
  const latest = await chrome.storage.local.get(PROFILE_KEYS);
  return sameWorkspace(editorWorkspace, latest) && editorPersona === (latest.jobxapplyActiveProfileId || "default");
}

function showConflict(result) {
  cloudConflict = result?.current ? { id: result.conflictId, state: result.current } : null;
  document.getElementById("conflictUI").style.display = cloudConflict ? "block" : "none";
}


const FIELDS = [
  "fullName", "firstName", "lastName", "email", "phone", "dob",
  "address", "city", "state", "country", "zip",
  "headline", "targetRole", "summary", "skills",
  "linkedin", "github", "portfolio",
  "experience", "education"
];

function setStatus(msg, cls = "") {
  const el = document.getElementById("status");
  if (!el) return;
  el.textContent = msg;
  el.className = cls;
}

function readFields() {
  const p = {};
  for (const f of FIELDS) {
    const el = document.getElementById(f);
    if (el) p[f] = el.value.trim();
  }
  return p;
}

function populateFields(p) {
  for (const f of FIELDS) {
    const el = document.getElementById(f);
    if (el) el.value = p[f] || "";
  }
}

async function loadPasscode() {
  return new Promise((r) => chrome.storage.local.get(["jobxapplyPasscode"], (res) => r(res.jobxapplyPasscode || "")));
}

// ── Save locally ─────────────────────────────────────────────────────────────
async function saveLocal(profile, passcode = undefined) {
  return profileStorageLock(async () => {
    const existing = await chrome.storage.local.get(PROFILE_KEYS);
    if (!sameWorkspace(editorWorkspace, existing) || editorPersona !== (existing.jobxapplyActiveProfileId || "default")) {
      throw new Error("The active profile changed. Reopen this editor before saving.");
    }
    const profiles = { ...existing.jobxapplyProfiles };
    let previous = profiles[editorPersona] || existing.jobxapplyProfile || {};
    if (previous.encryptedBlob) {
      previous = await decryptProfileData(previous, existing.jobxapplyPasscode || passcode || "");
    }
    profiles[editorPersona] = { ...previous, ...profile, id: editorPersona, profileName: profile.fullName || "My Profile" };
    const edit = profileEditMarker(existing, editorPersona);
    await chrome.storage.local.set({
      jobxapplyProfile: profiles[editorPersona], jobxapplyProfiles: profiles,
      jobxapplyActiveProfileId: editorPersona, ...edit,
      ...(passcode !== undefined ? { jobxapplyPasscode: passcode } : {})
    });
    return edit.jobxapplyProfileEdit[editorPersona];
  });
}

async function pushToCloud(profile, passcode, expectedVersion, expectedEdit) {
  const { jobxapplyToken } = await chrome.storage.local.get("jobxapplyToken");
  if (!jobxapplyToken) {
    setStatus("Sign in with Google to sync your cloud profile.", "warn");
    return false;
  }

  try {
    const encryptedProfile = passcode ? await encryptProfileData(profile, passcode) : profile;
    return new Promise((resolve) => {
      chrome.runtime.sendMessage(
        { type: "jobxapply:setProfile", profile: encryptedProfile, expectedVersion, expectedEdit, activeProfileId: editorPersona },
        async (res) => {
          if (chrome.runtime.lastError) {
            setStatus("Cloud sync failed — saved locally only", "warn");
            resolve(false);
            return;
          }
          if (res?.ok) {
            showConflict(null);
            setStatus("Saved and synced to cloud!", "ok");
            document.getElementById("conflictUI").style.display = "none";
            resolve(true);
          } else if (res?.conflict && res.current) {
            if (await editorIsCurrent()) showConflict(res);
            setStatus("Conflict detected — choose how to proceed", "warn");
            resolve(false);
          } else {
            // Server returned error but we already saved locally
            const errMsg = res?.error || res?.errors || "Server unavailable";
            setStatus(`Saved locally — Cloud sync failed: ${errMsg}`, "warn");
            resolve(false);
          }
        }
      );
    });
  } catch (err) {
    setStatus("Encryption error: " + err.message, "err");
    return false;
  }
}

// ── Fetch from cloud ─────────────────────────────────────────────────────────
async function fetchFromCloud(passcode) {
  const turn = ++pullSequence;
  const stamp = editorStamp();
  const edit = editSequence;
  if (!await editorIsCurrent()) throw new Error("The active profile changed. Reopen this editor.");
  setStatus("Fetching from cloud…");
  let res = await chrome.runtime.sendMessage({ type: "jobxapply:getProfile", force: true, preview: true, passcode });
  if (turn !== pullSequence) return;
  if (res?.pullId) {
    res = await chrome.runtime.sendMessage({
      type: "jobxapply:applyProfilePull", pullId: res.pullId,
      keepDraft: stamp !== baseline || stamp !== editorStamp() || edit !== editSequence
    });
  }
  if (turn !== pullSequence) return;
  if (!await editorIsCurrent()) return setStatus("The active profile changed. Reopen this editor.", "warn");
  if (res?.conflict) showConflict(res);
  if (!res?.ok) return setStatus(res?.error || "Cloud profile could not be read. Your draft was kept.", "warn");
  if (stamp !== editorStamp() || edit !== editSequence) {
    setStatus("Your unsaved editor changes were kept.", "warn");
    return;
  }
  populateFields(res.profile);
  baseline = editorStamp();
  showConflict(null);
  setStatus("Profile fetched and loaded from cloud!", "ok");
}

// ── Init ─────────────────────────────────────────────────────────────────────
(async function init() {
  // Load local profile
  const local = await new Promise((r) =>
    chrome.storage.local.get(["jobxapplyProfile", "jobxapplyProfiles", "jobxapplyActiveProfileId"], r)
  );
  let profile = local.jobxapplyProfile || {};
  if (local.jobxapplyProfiles && local.jobxapplyActiveProfileId) {
    profile = local.jobxapplyProfiles[local.jobxapplyActiveProfileId] || profile;
  }
  populateFields(profile);

  // Load cached passcode
  const cachedPasscode = await loadPasscode();
  const passcodeEl = document.getElementById("syncPasscode");
  if (passcodeEl && cachedPasscode) passcodeEl.value = cachedPasscode;
  baseline = editorStamp();
  document.addEventListener("input", () => { editSequence++; });
  const previousConflict = editorWorkspace.jobxapplyProfileConflict;
  if (previousConflict?.activeProfileId === editorWorkspace.jobxapplyActiveProfileId) {
    showConflict({ conflictId: previousConflict.id, current: previousConflict.state });
  }

  // Save Profile (local only)
  document.getElementById("save")?.addEventListener("click", async () => {
    const profile = readFields();
    setStatus("Saving…");
    try {
      const stamp = editorStamp();
      await saveLocal(profile);
      baseline = stamp;
      setStatus("Profile saved on this device!", "ok");
    } catch (e) {
      setStatus("Save failed: " + e.message, "err");
    }
  });

  // Save to Cloud
  document.getElementById("pushCloud")?.addEventListener("click", async () => {
    const profile = readFields();
    const passcode = passcodeEl?.value.trim() || "";
    setStatus("Saving locally first…");
    try {
      const stamp = editorStamp();
      const expectedEdit = await saveLocal(profile, passcode);
      baseline = stamp;
      await pushToCloud(profile, passcode, undefined, expectedEdit);
    } catch (error) { setStatus(error.message, "err"); }
  });

  // Fetch from Cloud
  document.getElementById("pullCloud")?.addEventListener("click", async (e) => {
    e.preventDefault();
    const passcode = passcodeEl?.value.trim() || "";
    try { await fetchFromCloud(passcode); } catch (error) { setStatus(error.message, "err"); }
  });

  // Conflict resolution
  document.getElementById("conflictUseServer")?.addEventListener("click", async () => {
    const conflictId = cloudConflict?.id;
    if (!conflictId || !await editorIsCurrent()) return;
    const stamp = editorStamp();
    try {
      // Keep the editor draft recoverable even if it was never explicitly saved.
      await saveLocal(readFields());
      const result = await chrome.runtime.sendMessage({ type: "jobxapply:applyProfilePull", conflictId });
      if (!result?.ok) return setStatus(result?.error || "Cloud version unavailable.", "warn");
      if (await editorIsCurrent() && stamp === editorStamp()) {
        populateFields(result.profile);
        baseline = editorStamp();
      }
      showConflict(null);
      setStatus("Cloud version loaded. Your previous draft was retained locally.", "ok");
    } catch (error) { setStatus(error.message, "err"); }
  });

  document.getElementById("conflictKeepLocal")?.addEventListener("click", async () => {
    if (!Number.isSafeInteger(cloudConflict?.state?.version)) return;
    const version = cloudConflict.state.version;
    const profile = readFields();
    const passcode = passcodeEl?.value.trim() || "";
    try {
      const stamp = editorStamp();
      const expectedEdit = await saveLocal(profile, passcode);
      baseline = stamp;
      setStatus("Saving local edits against the reviewed cloud revision…");
      await pushToCloud(profile, passcode, version, expectedEdit);
    } catch (error) { setStatus(error.message, "err"); }
  });

  document.getElementById("conflictReload")?.addEventListener("click", () => {
    window.location.reload();
  });

  const recover = document.getElementById("restoreLocalDraft");
  if (recover) {
    const refreshRecovery = async () => {
      const saved = await chrome.storage.local.get("jobxapplyProfileRecovery");
      recover.hidden = saved.jobxapplyProfileRecovery?.activeProfileId !== editorWorkspace.jobxapplyActiveProfileId ||
        !saved.jobxapplyProfileRecovery;
    };
    await refreshRecovery();
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && changes.jobxapplyProfileRecovery) void refreshRecovery();
    });
    recover.addEventListener("click", async () => {
      try {
        const saved = await chrome.storage.local.get("jobxapplyProfileRecovery");
        const recovery = saved.jobxapplyProfileRecovery;
        if (!recovery || recovery.activeProfileId !== editorWorkspace.jobxapplyActiveProfileId) return;
        populateFields(recovery.profile || {});
        editSequence++;
        setStatus("Previous draft loaded into the editor. Save it locally or sync after reviewing.", "warn");
      } catch (error) { setStatus(error.message, "err"); }
    });
  }

  document.getElementById("close")?.addEventListener("click", () => window.close());
})();
