export const ACCOUNT_KEYS = [
  "jobxapplyProfile", "jobxapplyProfiles", "jobxapply_profile", "jobxapplyActiveProfileId",
  "jobxapplyProfileEdit", "jobxapplyProfileConflict", "jobxapplyProfileRecovery",
  "jobxapplyPasscode", "jobxapplyApplications", "jobxapplyApprovedAnswers",
  "jobxapplyDefaultResumes", "jobxapplyState", "jobxapplyCustomMaps", "jobxapplyEntitlement"
];

const slot = id => "jobxapplyVault:" + encodeURIComponent(id);
const pendingKey = "jobxapplyPendingAccount";

export async function finishPendingAccountSwitch(storage) {
  const current = await storage.get([
    pendingKey, "jobxapplyAccountId", "jobxapplyEmail", ...ACCOUNT_KEYS
  ]);
  const pending = current[pendingKey];
  if (!pending) return;
  const existingId = current.jobxapplyAccountId;
  const email = current.jobxapplyEmail?.toLowerCase() || "";
  const sameOwner = existingId ? existingId === pending.accountId : email && email === pending.email;
  const destination = slot(pending.accountId);
  const legacy = slot("legacy:" + (email || "unassigned"));
  const saved = await storage.get([destination, legacy]);
  const archived = Object.fromEntries(ACCOUNT_KEYS.filter(key => Object.hasOwn(current, key)).map(key => [key, current[key]]));
  const incoming = sameOwner ? archived : saved[destination] || {};
  const snapshot = {};
  if (!sameOwner && Object.keys(archived).length) {
    if (existingId) snapshot[slot(existingId)] = archived;
    else if (!saved[legacy]) snapshot[legacy] = archived;
    else snapshot[slot("legacy-backup:" + crypto.randomUUID())] = archived;
  }
  await storage.set({
    ...Object.fromEntries(ACCOUNT_KEYS.map(key => [key, Object.hasOwn(incoming, key) ? incoming[key] : key === "jobxapplyApplications" ? [] : key === "jobxapplyActiveProfileId" ? "default" : null])),
    ...snapshot,
    [destination]: null,
    [pendingKey]: null,
    jobxapplyWorkspaceGeneration: crypto.randomUUID(),
    jobxapplyAccountId: pending.accountId,
    jobxapplyEmail: pending.email,
    jobxapplyToken: pending.accessToken,
    jobxapplyRenewalToken: pending.renewalToken,
    jobxapplyAccessExpiresAt: pending.accessExpiresAt,
    jobxapplyEntitlement: sameOwner ? incoming.jobxapplyEntitlement ?? null : null
  });
}

export async function waitForAccountWorkspace() {
  const status = await chrome.runtime.sendMessage({ type: "jobxapply:accountWorkspaceReady" });
  if (!status?.ok) throw new Error("The account workspace could not open safely. Reopen the extension.");
}
