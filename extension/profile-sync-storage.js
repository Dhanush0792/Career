export const PROFILE_KEYS = [
  "jobxapplyAccountId", "jobxapplyEmail", "jobxapplyWorkspaceGeneration",
  "jobxapplyActiveProfileId", "jobxapplyProfiles", "jobxapplyProfile",
  "jobxapplyPasscode", "jobxapplyState", "jobxapplyProfileEdit", "jobxapplyProfileConflict"
];

export function profileStorageLock(write) {
  return navigator.locks.request("jobxapply:profile-storage", write);
}

export function trackerStorageLock(write) {
  return navigator.locks.request("jobxapply:tracker-storage", write);
}

export function workspaceIdentity(state) {
  return [state.jobxapplyAccountId ?? null, state.jobxapplyEmail ?? null, state.jobxapplyWorkspaceGeneration ?? null];
}

export function sameWorkspace(a, b) {
  return JSON.stringify(workspaceIdentity(a)) === JSON.stringify(workspaceIdentity(b));
}

export function sameProfile(a, b) {
  return sameWorkspace(a, b) && PROFILE_KEYS.slice(3, -1).every(key => JSON.stringify(a[key]) === JSON.stringify(b[key]));
}

export function profileEditMarker(state, personaId) {
  return { jobxapplyProfileEdit: { ...state.jobxapplyProfileEdit, [personaId]: crypto.randomUUID() } };
}

export function pendingProfile(state) {
  return Boolean(Object.keys(state.jobxapplyProfileEdit || {}).length || state.jobxapplyState?.pending ||
    (state.jobxapplyState?.profiles && JSON.stringify(state.jobxapplyProfiles) !== JSON.stringify(state.jobxapplyState.profiles)));
}
