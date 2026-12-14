function getSavedClList() {
  try { return JSON.parse(localStorage.getItem('jxa_saved_cover_letters') || '[]'); } catch (_) { return []; }
}
function saveCurrentClToList() {
  const company = document.getElementById('intake-cl-company')?.value?.trim() || document.getElementById('cl-company')?.value?.trim() || 'Target Company';
  const role = document.getElementById('intake-cl-role')?.value?.trim() || document.getElementById('cl-role')?.value?.trim() || 'Role';
  const html = document.getElementById('letter-preview-content')?.innerHTML || '';
  if (!html || html.length < 30) return;
  const list = getSavedClList();
  list.unshift({ id: 'cl_' + Date.now(), company, role, html, updatedAt: new Date().toISOString() });
  localStorage.setItem('jxa_saved_cover_letters', JSON.stringify(list.slice(0, 25)));
}
function renderSavedClList() {
  const host = document.getElementById('cl-saved-list');
  if (!host) return;
  const list = getSavedClList();
  if (!list.length) {
    host.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:32px;color:#64748B;font-size:13.5px;">No saved cover letters yet. Create one to see it here.</div>';
    return;
  }
  host.innerHTML = list.map((item, idx) => `
    <div class="cl-saved-card">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
        <div>
          <div style="font-weight:700;font-size:15px;color:#0A2540;">${item.role}</div>
          <div style="font-size:13px;color:#635BFF;font-weight:600;">${item.company}</div>
        </div>
        <span class="jxa-badge jxa-badge-neutral">${new Date(item.updatedAt).toLocaleDateString()}</span>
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
  const item = getSavedClList()[idx];
  if (!item) return;
  const box = document.getElementById('letter-preview-content');
  if (box) box.innerHTML = item.html;
  switchClTopTab('create');
  if (typeof showCoverLetterEditor === 'function') showCoverLetterEditor(false);
}
function downloadSavedCl(idx) {
  const item = getSavedClList()[idx];
  if (!item) return;
  const tmp = document.createElement('div');
  tmp.innerHTML = item.html;
  const blob = new Blob([tmp.innerText], { type: 'text/plain;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = (item.company + '_' + item.role + '_Cover_Letter.txt').replace(/[^a-zA-Z0-9_-]/g, '_');
  a.click();
}
function deleteSavedCl(idx) {
  const list = getSavedClList();
  list.splice(idx, 1);
  localStorage.setItem('jxa_saved_cover_letters', JSON.stringify(list));
  renderSavedClList();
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
document.addEventListener('DOMContentLoaded', () => {
  const origTrigger = window.triggerCoverLetterGeneration;
  if (typeof origTrigger === 'function') {
    window.triggerCoverLetterGeneration = async function() {
      const generated = await origTrigger.apply(this, arguments);
      if (generated) saveCurrentClToList();
      return generated;
    };
  }
});

document.addEventListener("DOMContentLoaded", function () {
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
    generate: function () { triggerCoverLetterGeneration(); },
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
