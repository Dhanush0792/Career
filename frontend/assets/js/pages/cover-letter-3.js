let coverLetterWriteInFlight = 0;
let activeCoverLetterDraftId = "";
let coverLetterDraftQueue = Promise.resolve();

const targetKey = draft => [draft.companyName || draft.company, draft.role].map(value =>
  String(value || "").trim().replace(/\s+/g, " ").toLowerCase()).join("|");

function latestCoverLetterProfile() {
  try { return JSON.parse(localStorage.getItem("jxa_local_state"))?.profile || userProfile; }
  catch { return userProfile; }
}

function getSavedClList(profile = latestCoverLetterProfile()) {
  const drafts = Array.isArray(profile.coverLetterDrafts) ? profile.coverLetterDrafts : [];
  const current = profile.coverLetter;
  const fallback = !drafts.length && current?.richText && (current.role || current.companyName)
    ? [{ ...current, id: current.id || "existing", updatedAt: current.updatedAt || "" }] : [];
  const unique = new Map();
  for (const item of [...drafts, ...fallback]) {
    if (item?.id && !unique.has(targetKey(item))) unique.set(targetKey(item), item);
  }
  return [...unique.values()];
}

// Legacy browser history was unscoped. Offer only entries tied to the signed-in
// profile's displayed email and never upload them until the user edits one.
function visibleCoverLetterDrafts() {
  const profile = latestCoverLetterProfile();
  const drafts = getSavedClList(profile);
  const email = (localStorage.getItem("jxa_user_email") || "").trim().toLowerCase();
  if (!email || !window.DOMPurify) return drafts;
  try {
    const entries = JSON.parse(localStorage.getItem("jxa_saved_cover_letters") || "[]");
    const keys = new Set(drafts.map(targetKey));
    for (const item of entries) {
      const fragment = DOMPurify.sanitize(item.html || "", { RETURN_DOM_FRAGMENT: true });
      const emails = fragment.textContent.toLowerCase().match(/[^\s<>·|,]+@[^\s<>·|,]+\.[a-z]{2,}/g) || [];
      if (!emails.includes(email) || !item.id) continue;
      const draft = { id: item.id, role: item.role, companyName: item.company, updatedAt: item.updatedAt,
        richText: DOMPurify.sanitize(item.html), legacyDeviceOnly: true };
      const key = targetKey(draft);
      if (keys.has(key)) continue;
      keys.add(key);
      drafts.push(draft);
    }
  } catch {}
  return drafts;
}

function letterStatus(message) {
  for (const id of ["cl-cloud-status", "cl-editor-sync-status", "cl-gen-status-log"]) {
    const target = document.getElementById(id);
    if (target) target.textContent = message;
  }
}

function showCoverLetterBackup() {
  const button = document.getElementById("cl-backup-draft");
  const draft = latestCoverLetterProfile().coverLetter;
  if (!button) return;
  button.hidden = !draft?.richText || !hasPendingCloudSync();
  button.onclick = () => {
    const latest = latestCoverLetterProfile().coverLetter;
    if (!latest?.richText) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(latest, null, 2)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "jobxapply-pending-cover-letter.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
}

function queueCoverLetterWrite(change) {
  const run = async () => {
    coverLetterWriteInFlight++;
    try {
      const profile = latestCoverLetterProfile();
      const next = change(profile);
      if (!next) return;
      const result = await saveProfile(next);
      userProfile = result?.state?.profile || next;
      const message = result?.syncedToCloud ? "Cover letter synced to cloud." :
        result?.status === 409 ? "Saved on this device. Cloud has a newer profile. Review the sync conflict in Career Profile." :
        result?.status ? "Saved on this device. Cloud sync was rejected." : "Saved on this device. Waiting for cloud sync.";
      letterStatus(message);
      showCoverLetterBackup();
      addLog(message);
      renderSavedClList();
    } finally { coverLetterWriteInFlight--; }
  };
  const next = coverLetterDraftQueue.then(run);
  coverLetterDraftQueue = next.catch(() => letterStatus("Could not save the cover letter. Please retry."));
  return coverLetterDraftQueue;
}

function writeCoverLetterDraft(data) {
  if (!data.richText) return;
  return queueCoverLetterWrite(profile => {
    const drafts = getSavedClList(profile);
    const matching = drafts.find(item => targetKey(item) === targetKey(data));
    const active = drafts.find(item => item.id === activeCoverLetterDraftId);
    const existing = matching || active;
    if (existing && Object.keys(data).every(field => existing[field] === data[field])) return;
    const draft = { ...data, id: existing?.id || crypto.randomUUID(), updatedAt: new Date().toISOString() };
    activeCoverLetterDraftId = draft.id;
    return { ...profile, coverLetter: draft, coverLetterDrafts: [draft, ...drafts.filter(item =>
      item.id !== draft.id && targetKey(item) !== targetKey(draft))].slice(0, 25) };
  });
}

function renderSavedClList() {
  const host = document.getElementById('cl-saved-list');
  if (!host) return;
  const list = visibleCoverLetterDrafts();
  if (!list.length) {
    host.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:32px;color:#64748B;font-size:13.5px;">No saved cover letters yet. Create one to see it here.</div>';
    return;
  }
  const escaped = value => String(value || "").replace(/[&<>"']/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[ch]);
  host.innerHTML = list.map((item, idx) => `
    <div class="cl-saved-card">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
        <div>
          <div style="font-weight:700;font-size:15px;color:#0A2540;">${escaped(item.role)}</div>
          <div style="font-size:13px;color:#635BFF;font-weight:600;">${escaped(item.companyName)}</div>
        </div>
        <span class="jxa-badge jxa-badge-neutral">${item.legacyDeviceOnly ? "On this device" : item.updatedAt ? new Date(item.updatedAt).toLocaleDateString() : ""}</span>
      </div>
      <div style="display:flex;gap:8px;margin-top:auto;padding-top:8px;">
        <button type="button" class="jxa-btn jxa-btn-primary jxa-btn-sm" data-cl-load="${idx}">Edit</button>
        <button type="button" class="jxa-btn jxa-btn-secondary jxa-btn-sm" data-cl-dl="${idx}">Download</button>
        <button type="button" class="jxa-btn jxa-btn-secondary jxa-btn-sm" style="color:#DC2626;" data-cl-del="${idx}">Delete</button>
      </div>
    </div>
  `).join('');
}
function loadSavedCl(idx) {
  const item = visibleCoverLetterDrafts()[idx];
  if (!item) return;
  activeCoverLetterDraftId = item.id;
  updateFieldsFromSync(item);
  switchClTopTab('create');
  if (typeof showCoverLetterEditor === 'function') showCoverLetterEditor(false);
}
function downloadSavedCl(idx) {
  const item = visibleCoverLetterDrafts()[idx];
  if (!item) return;
  const tmp = document.createElement('div');
  tmp.innerHTML = DOMPurify.sanitize(item.richText || '');
  const blob = new Blob([tmp.textContent], { type: 'text/plain;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = (item.companyName + '_' + item.role + '_Cover_Letter.txt').replace(/[^a-zA-Z0-9_-]/g, '_');
  a.click();
}
function deleteSavedCl(idx) {
  const item = visibleCoverLetterDrafts()[idx];
  if (!item || !window.confirm("Delete this saved cover letter?")) return;
  if (item.legacyDeviceOnly) {
    const entries = JSON.parse(localStorage.getItem("jxa_saved_cover_letters") || "[]");
    localStorage.setItem("jxa_saved_cover_letters", JSON.stringify(entries.filter(entry => targetKey(entry) !== targetKey(item))));
    renderSavedClList();
    return;
  }
  return queueCoverLetterWrite(profile => {
    const rest = getSavedClList(profile).filter(entry => entry.id !== item.id);
    return { ...profile, coverLetterDrafts: rest,
      coverLetter: profile.coverLetter?.id === item.id || targetKey(profile.coverLetter || {}) === targetKey(item)
        ? rest[0] || {} : profile.coverLetter };
  });
}
function switchClTopTab(mode) {
  const tCreate = document.getElementById('cl-tab-create');
  const tSaved = document.getElementById('cl-tab-saved');
  const pSaved = document.getElementById('cl-saved-letters-panel');
  const intake = document.getElementById('cl-intake-screen');
  const app = document.getElementById('cl-workspace-grid');
  if (mode === 'saved') {
    tCreate?.classList.remove('active');
    tSaved?.classList.add('active');
    if (pSaved) pSaved.style.display = 'block';
    if (intake) intake.style.display = 'none';
    if (app) app.style.display = 'none';
    renderSavedClList();
  } else {
    tSaved?.classList.remove('active');
    tCreate?.classList.add('active');
    if (pSaved) pSaved.style.display = 'none';
    if (intake) intake.style.display = 'flex';
    if (app) app.style.display = 'none';
  }
}
document.addEventListener("DOMContentLoaded", function () {
  showCoverLetterBackup();
  ["intake-cl-role", "intake-cl-experience", "intake-cl-pitch"].forEach(function (id) {
    var el = document.getElementById(id);
    if (el) el.addEventListener("change", syncCoverLetterIntake);
  });
  ["role-input", "cl-experience-level"].forEach(function (id) {
    var el = document.getElementById(id);
    if (el) el.addEventListener("change", handleCoverLetterRoleSelection);
  });
  var sumSel = document.getElementById("summary-select");
  if (sumSel) sumSel.addEventListener("change", applyPredefinedSummary);
  var prevBox = document.getElementById("letter-preview-content");
  if (prevBox) prevBox.addEventListener("input", onPreviewEdit);

  var acts = {
    showEditorFalse: function () { showCoverLetterEditor(false); },
    generate: function () { activeCoverLetterDraftId = ""; triggerCoverLetterGeneration(); },
    showIntake: function () { showCoverLetterIntake(); },
    zoomOut: function () { changeZoom(-0.05); },
    zoomIn: function () { changeZoom(0.05); },
    zoomFit: function () { resetZoomToFit(); },
    toggleExport: function (e) { toggleExportMenu(e); },
    copyLatex: function (e) { e.preventDefault(); copyLatexCode(); },
    dlLatex: function (e) { e.preventDefault(); downloadLatexFile(); },
    exportText: function (e) { e.preventDefault(); exportText(); },
    print: function (e) { e.preventDefault(); window.print(); }
  };
  document.addEventListener("click", function (e) {
    var t = e.target && e.target.closest;
    if (!t) return;
    var el;
    if ((el = e.target.closest("[data-cl-top-tab]"))) { switchClTopTab(el.dataset.clTopTab); return; }
    if ((el = e.target.closest("[data-cl-acc]"))) { toggleAccordion(el.dataset.clAcc); return; }
    if ((el = e.target.closest("[data-cl-tab]"))) { switchTab(el.dataset.clTab); return; }
    if ((el = e.target.closest("[data-cl-act]"))) { var fn = acts[el.dataset.clAct]; if (fn) fn(e); return; }
    if ((el = e.target.closest("[data-cl-load]"))) { loadSavedCl(Number(el.dataset.clLoad)); return; }
    if ((el = e.target.closest("[data-cl-dl]"))) { downloadSavedCl(Number(el.dataset.clDl)); return; }
    if ((el = e.target.closest("[data-cl-del]"))) { deleteSavedCl(Number(el.dataset.clDel)); return; }
  });
});
