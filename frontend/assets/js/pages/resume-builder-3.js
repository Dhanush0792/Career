    if (typeof requireAuth === "function") {
      requireAuth();
    }

    const Engine = window.JobXApplyResumeEngine;
    let activeUserProfile = {};
    let activeProfileRevision = 0;
    let currentNormalized = null;
    let userZoomScale = null;
    let syncState = "synced";
    let sectionVisibilityState = {};
    let previewDebounceTimer = null;

    function getDraftStorageKey() {
      const uid = localStorage.getItem("jxa_user_id") || localStorage.getItem("jxa_user_email") || "anon";
      return `jxa_resume_draft_v2_${uid}`;
    }

    function setSyncBadge(state, label) {
      syncState = state;
      const el = document.getElementById("sync-status-badge");
      if (!el) return;
      const styles = {
        synced: { bg: "#E3F7EA", fg: "#0E6B32", bd: "#BBF7D0", text: label || "Synced with Profile" },
        unsaved: { bg: "#FFF0D9", fg: "#805117", bd: "#F4CD95", text: label || "Unsaved Resume Changes" },
        profile_updated: { bg: "#EDEBFF", fg: "#443ACB", bd: "#DCD7FE", text: label || "Profile Updated" },
        error: { bg: "#FEE2E2", fg: "#A12626", bd: "#FECACA", text: label || "Sync Failed" },
        offline: { bg: "#EEF2F7", fg: "#33465C", bd: "#E3E8EE", text: label || "Offline / Last Draft" }
      };
      const st = styles[state] || styles.synced;
      el.style.background = st.bg;
      el.style.color = st.fg;
      el.style.borderColor = st.bd;
      el.textContent = st.text;
    }

    window.toggleAccordion = function (id) {
      const el = document.getElementById(id);
      if (!el) return;
      el.classList.toggle("open");
      el.querySelector('.accordion-header')?.setAttribute('aria-expanded', String(el.classList.contains('open')));
      const ch = el.querySelector(".accordion-chevron");
      if (ch) ch.textContent = el.classList.contains("open") ? "[ - ]" : "[ + ]";
    };

    
    let currentEditorMode = "fields";
    let customSectionsState = [];
    let sectionOrderState = [];
    let manualPageBreaksState = {};
    let layoutSettingsState = {};
    let customLatexSourceState = "";
    let customLatexModifiedState = false;
    let previewRevisionCounter = 0;
    const undoStack = [];
    const redoStack = [];
    let lastSnapshotJson = "";

    function pushUndoSnapshot() {
      const snap = JSON.stringify(collectEditorDraft());
      if (snap === lastSnapshotJson) return;
      if (lastSnapshotJson) undoStack.push(lastSnapshotJson);
      if (undoStack.length > 30) undoStack.shift();
      redoStack.length = 0;
      lastSnapshotJson = snap;
    }

    function studioUndo() {
      if (!undoStack.length) return;
      const cur = JSON.stringify(collectEditorDraft());
      redoStack.push(cur);
      const prev = JSON.parse(undoStack.pop());
      lastSnapshotJson = JSON.stringify(prev);
      draftUsesProfile = prev.useProfile !== false;
      const norm = Engine.normalizeProfileToResume(draftUsesProfile ? activeUserProfile : {}, prev, { templateId: prev.templateId });
      applyNormalizedToEditor(norm);
      updatePreview(true);
    }

    function studioRedo() {
      if (!redoStack.length) return;
      const cur = JSON.stringify(collectEditorDraft());
      undoStack.push(cur);
      const next = JSON.parse(redoStack.pop());
      lastSnapshotJson = JSON.stringify(next);
      draftUsesProfile = next.useProfile !== false;
      const norm = Engine.normalizeProfileToResume(draftUsesProfile ? activeUserProfile : {}, next, { templateId: next.templateId });
      applyNormalizedToEditor(norm);
      updatePreview(true);
    }

    function switchEditorMode(mode) {
      if (currentEditorMode === "visual" && mode !== "visual") {
        syncVisualToFields(false);
      }
      if (currentEditorMode === "latex" && mode !== "latex" && customLatexModifiedState) {
        if (!confirm("You have unsaved custom LaTeX source edits. Keep your custom LaTeX revision in the background and switch modes?")) {
          return;
        }
      }
      currentEditorMode = mode;
      ["fields", "visual", "latex"].forEach(m => {
        const pane = document.getElementById("mode-" + m + "-pane");
        const tab = document.getElementById("tab-mode-" + m);
        if (pane) pane.style.display = (m === mode) ? "block" : "none";
        if (tab) {
          tab.setAttribute("aria-selected", String(m === mode));
          tab.style.background = (m === mode) ? "#EDEBFF" : "transparent";
          tab.style.color = (m === mode) ? "#635BFF" : "#5F7089";
          tab.style.fontWeight = (m === mode) ? "600" : "500";
        }
      });
      if (mode === "visual" && window.JobXApplyResumeStudio) {
        if (!currentNormalized) updatePreview(true);
        const surf = document.getElementById("visual-editor-surface");
        if (surf) surf.innerHTML = window.JobXApplyResumeStudio.renderVisualEditableHtml(currentNormalized, Engine.escHtml);
      }
      if (mode === "latex") {
        if (!currentNormalized) updatePreview(true);
        const ta = document.getElementById("latex-source-editor");
        const ln = document.getElementById("latex-line-numbers");
        const badge = document.getElementById("latex-mod-badge");
        const tex = customLatexModifiedState && customLatexSourceState
          ? customLatexSourceState
          : Engine.renderResumeLatex(currentNormalized, currentNormalized.templateId);
        if (ta) ta.value = tex;
        if (ln && window.JobXApplyResumeStudio) ln.textContent = window.JobXApplyResumeStudio.formatLineNumbers(tex);
        if (badge) {
          badge.textContent = customLatexModifiedState ? "Custom LaTeX Modified" : "Synced with Structured Draft";
          badge.style.color = customLatexModifiedState ? "#fcd34d" : "#34d399";
        }
      }
    }

    function execVisualCmd(cmd) {
      document.execCommand(cmd, false, null);
      syncVisualToFields(false);
    }

    function insertVisualLink() {
      const url = prompt("Enter URL (https:// or mailto:):", "https://");
      if (url && /^(https?:\/\/|mailto:)/i.test(url.trim())) {
        document.execCommand("createLink", false, url.trim());
        syncVisualToFields(false);
      }
    }

    function syncVisualToFields(showMsg) {
      const surf = document.getElementById("visual-editor-surface");
      if (!surf || !window.JobXApplyResumeStudio) return;
      surf.innerHTML = window.JobXApplyResumeStudio.sanitizeVisualHtml(surf.innerHTML);
      const patch = window.JobXApplyResumeStudio.extractDraftUpdatesFromVisual(surf);
      if (patch.fullName !== undefined && document.getElementById("res-name")) document.getElementById("res-name").value = patch.fullName;
      if (patch.headline !== undefined && document.getElementById("res-headline")) document.getElementById("res-headline").value = patch.headline;
      if (patch.summary !== undefined && document.getElementById("res-summary")) document.getElementById("res-summary").value = patch.summary;
      if (Array.isArray(patch.customSectionsPatch)) {
        patch.customSectionsPatch.forEach(cp => {
          const found = customSectionsState.find(c => c.id === cp.id);
          if (found) { found.title = cp.title; found.paragraphs = cp.paragraphs; found.items = cp.items; }
        });
        renderCustomSections();
      }
      markUnsavedAndUpdate();
      if (showMsg && typeof showToast === "function") showToast("Visual edits synced to Fields!", "success");
    }

    function onLatexSourceInput() {
      const ta = document.getElementById("latex-source-editor");
      const ln = document.getElementById("latex-line-numbers");
      const badge = document.getElementById("latex-mod-badge");
      if (!ta) return;
      customLatexSourceState = ta.value;
      customLatexModifiedState = true;
      setSyncBadge("unsaved", "Unsaved LaTeX changes");
      if (ln && window.JobXApplyResumeStudio) ln.textContent = window.JobXApplyResumeStudio.formatLineNumbers(ta.value);
      if (badge) { badge.textContent = "Custom LaTeX Modified"; badge.style.color = "#fcd34d"; }
    }

    async function canExportLatex() {
      try {
        const token = getEffectiveAuthToken();
        const response = await fetch(`${SYNC_API}/subscription`, {
          headers: { Authorization: `Bearer ${token || ""}` }, cache: "no-store"
        });
        if (!response.ok) throw new Error("Subscription could not be verified.");
        const { subscription } = await response.json();
        const template = document.getElementById("res-template-id").value;
        if (subscription?.capabilities?.latexExport && subscription.limits?.resumeTemplates?.includes(template)) return true;
        showToast("LaTeX export is available on Pro.", "info");
      } catch {
        showToast("Subscription could not be verified. Try again online.", "error");
      }
      return false;
    }

    async function copyLatexFromWorkspace() {
      if (!await canExportLatex()) return;
      const ta = document.getElementById("latex-source-editor");
      const tex = ta ? ta.value : "";
      navigator.clipboard.writeText(tex).then(() => { if (typeof showToast === "function") showToast("LaTeX copied!", "success"); });
    }

    async function downloadLatexFromWorkspace() {
      if (!await canExportLatex()) return;
      const ta = document.getElementById("latex-source-editor");
      const tex = ta ? ta.value : "";
      const blob = new Blob([tex], { type: "text/plain" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "resume_" + (currentNormalized?.templateId || "F01") + (customLatexModifiedState ? "_custom.tex" : ".tex");
      a.click();
      URL.revokeObjectURL(url);
    }

    function resetLatexToGenerated() {
      customLatexModifiedState = false;
      customLatexSourceState = "";
      switchEditorMode("latex");
      if (typeof showToast === "function") showToast("LaTeX reset to generated structured source.", "success");
    }

    function latexFindAndReplace() {
      const ta = document.getElementById("latex-source-editor");
      const f = document.getElementById("latex-find-input")?.value || "";
      const r = document.getElementById("latex-replace-input")?.value || "";
      if (!ta || !f) return;
      ta.value = ta.value.split(f).join(r);
      onLatexSourceInput();
    }

    function addCustomSectionFromPreset() {
      const sel = document.getElementById("custom-section-preset");
      let title = sel ? sel.value : "Custom Section";
      if (title === "Custom Section") {
        const entered = prompt("Enter custom section title:", "Publications & Talks");
        if (!entered || !entered.trim()) return;
        title = entered.trim();
      }
      const id = "custom_" + Date.now();
      customSectionsState.push({ id, title, paragraphs: "", items: [], selected: true });
      if (!sectionOrderState.includes(id)) sectionOrderState.push(id);
      renderCustomSections();
      renderSectionVisibilityControls(sectionOrderState, sectionVisibilityState);
      markUnsavedAndUpdate();
    }

    function renderCustomSections() {
      const wrap = document.getElementById("custom-sections-container");
      if (!wrap) return;
      wrap.innerHTML = "";
      customSectionsState.forEach((cs, idx) => {
        const box = document.createElement("div");
        box.className = "accordion-section open";
        box.innerHTML = '<div class="accordion-header"><span class="accordion-title">CUSTOM // ' + Engine.escHtml(cs.title) + '</span><span class="accordion-chevron">[ - ]</span></div>' +
          '<div class="accordion-body"><div class="cf">' +
          '<div class="fg"><label>Section Title</label><input type="text" data-cs="title"></div>' +
          '<div class="fg"><label style="display:flex;align-items:center;gap:6px;margin-top:18px;"><input type="checkbox" data-cs="selected"> Include in resume</label></div>' +
          '<div class="fg cf-full"><label>Paragraph Text (optional)</label><textarea data-cs="paragraphs" rows="2"></textarea></div>' +
          '<div class="fg cf-full"><label>Bullet Items (one per line)</label><textarea data-cs="items" rows="3"></textarea></div>' +
          '</div><div style="display:flex;justify-content:flex-end;gap:6px;margin-top:6px;"><button type="button" data-cs="remove" style="background:rgba(239,68,68,0.12);border:1px solid rgba(239,68,68,0.3);color:#f87171;font-size:10px;padding:3px 8px;border-radius:5px;cursor:pointer;">Remove Section</button></div></div>';
        box.querySelector('[data-cs="title"]').value = cs.title || "";
        box.querySelector('[data-cs="selected"]').checked = cs.selected !== false;
        box.querySelector('[data-cs="paragraphs"]').value = cs.paragraphs || "";
        box.querySelector('[data-cs="items"]').value = Array.isArray(cs.items) ? cs.items.join("\n") : "";
        box.querySelector('[data-cs="title"]').oninput = (e) => { cs.title = e.target.value; box.querySelector('.accordion-title').textContent = 'CUSTOM // ' + cs.title; markUnsavedAndUpdate(); };
        box.querySelector('[data-cs="selected"]').onchange = (e) => { cs.selected = e.target.checked; markUnsavedAndUpdate(); };
        box.querySelector('[data-cs="paragraphs"]').oninput = (e) => { cs.paragraphs = e.target.value; markUnsavedAndUpdate(); };
        box.querySelector('[data-cs="items"]').oninput = (e) => { cs.items = e.target.value.split("\n").map(x => x.trim()).filter(Boolean); markUnsavedAndUpdate(); };
        box.querySelector('[data-cs="remove"]').onclick = () => {
          customSectionsState.splice(idx, 1);
          sectionOrderState = sectionOrderState.filter(k => k !== cs.id);
          renderCustomSections();
          renderSectionVisibilityControls(sectionOrderState, sectionVisibilityState);
          markUnsavedAndUpdate();
        };
        wrap.appendChild(box);
      });
    }

    function readLayoutInputs() {
      const numOrUndef = (id) => { const v = document.getElementById(id)?.value; return v !== "" && v !== undefined ? Number(v) : undefined; };
      const ruleVal = document.getElementById("lay-rule")?.value;
      return {
        density: document.getElementById("lay-density")?.value || "balanced",
        fontFamily: document.getElementById("lay-font")?.value || undefined,
        pageSize: document.getElementById("lay-pagesize")?.value || "A4",
        headerAlign: document.getElementById("lay-align")?.value || undefined,
        nameSizePt: numOrUndef("lay-namesize"),
        bodySizePt: numOrUndef("lay-bodysize"),
        headingSizePt: numOrUndef("lay-headsize"),
        lineHeight: numOrUndef("lay-lineheight"),
        marginIn: numOrUndef("lay-margin"),
        sectionSpacingPt: numOrUndef("lay-secgap"),
        entrySpacingPt: numOrUndef("lay-entgap"),
        bulletStyle: document.getElementById("lay-bullet")?.value || "disc",
        accentColor: document.getElementById("lay-accent")?.value || undefined,
        sectionRule: ruleVal === "true" ? true : (ruleVal === "false" ? false : undefined),
        manualLayout: Boolean(document.getElementById("lay-manual")?.checked)
      };
    }

    function onLayoutSettingChange(markManual) {
      if (markManual && document.getElementById("lay-manual")) {
        document.getElementById("lay-manual").checked = true;
      }
      layoutSettingsState = readLayoutInputs();
      markUnsavedAndUpdate();
    }

    function applyAutoFitLayout() {
      if (document.getElementById("lay-manual")) document.getElementById("lay-manual").checked = false;
      ["lay-namesize","lay-bodysize","lay-headsize","lay-lineheight","lay-margin","lay-secgap","lay-entgap"].forEach(id => {
        const el = document.getElementById(id); if (el) el.value = "";
      });
      layoutSettingsState = { ...readLayoutInputs(), autoFit: true, manualLayout: false };
      markUnsavedAndUpdate();
      if (typeof showToast === "function") showToast("Auto Fit applied within safe typography bounds.", "success");
    }

    function resetLayoutSettings() {
      layoutSettingsState = {};
      ["lay-font","lay-align","lay-namesize","lay-bodysize","lay-headsize","lay-lineheight","lay-margin","lay-secgap","lay-entgap","lay-accent","lay-rule"].forEach(id => {
        const el = document.getElementById(id); if (el) el.value = "";
      });
      if (document.getElementById("lay-density")) document.getElementById("lay-density").value = "balanced";
      if (document.getElementById("lay-pagesize")) document.getElementById("lay-pagesize").value = "A4";
      if (document.getElementById("lay-bullet")) document.getElementById("lay-bullet").value = "disc";
      if (document.getElementById("lay-manual")) document.getElementById("lay-manual").checked = false;
      markUnsavedAndUpdate();
    }

    function attachRowControls(row, list) {
      const bar = document.createElement("div");
      bar.style.cssText = "display:flex;gap:4px;align-items:center;";
      const mk = (lbl, fn, col) => {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = lbl;
        b.style.cssText = "background:#F8FAFC;border:1px solid #E3E8EE;color:" + (col || "#cbd5e1") + ";font-size:10px;padding:2px 6px;border-radius:4px;cursor:pointer;";
        b.onclick = () => { fn(); markUnsavedAndUpdate(); };
        return b;
      };
      bar.appendChild(mk("Up", () => { if (row.previousElementSibling) list.insertBefore(row, row.previousElementSibling); }));
      bar.appendChild(mk("Down", () => { if (row.nextElementSibling) list.insertBefore(row.nextElementSibling, row); }));
      bar.appendChild(mk("Remove", () => row.remove(), "#f87171"));
      row.lastElementChild.appendChild(bar);
    }

    function saveSelectedToMasterProfile() {
      updatePreview();
      const norm = currentNormalized;
      const email = localStorage.getItem("jxa_user_email");
      if (!norm || !email) return;
      const visible = section => norm.sectionVisibility[section] !== false;
      const rows = (section, entries) => visible(section) ? entries.filter(entry => entry.selected !== false) : [];
      const links = Object.fromEntries(norm.contact.links.map(link => [link.type, link.url]));
      const document = {
        classification: { docType: "resume", confidence: "explicit draft" },
        contact: { fullName: norm.contact.fullName, email: norm.contact.email, phone: norm.contact.phone, ...links },
        summary: visible("summary") ? norm.professional.summary : "",
        skills: visible("skills") ? norm.skillGroups.flatMap(group => group.items) : [],
        experience: rows("experience", norm.experience),
        education: rows("education", norm.education),
        projects: rows("projects", norm.projects),
        certifications: rows("certifications", norm.certifications),
        customSections: norm.customSections.filter(item => item.selected !== false && visible(item.id)),
        languages: visible("languages") ? norm.languages : [],
        achievements: visible("achievements") ? norm.achievements : [],
        additionalInformation: visible("additional") ? norm.additionalInformation : []
      };
      try {
        sessionStorage.setItem("jxa_pending_resume_review", JSON.stringify({ email, document, fileName: "Resume Studio draft" }));
        window.location.href = "profile-setup.html";
      } catch {
        showToast("The profile review could not be opened. Try again.", "error");
      }
    }

    function getActiveUserId() {
      const fallback = localStorage.getItem("jxa_user_id") || localStorage.getItem("jxa_user_email") || "anon";
      try { return JSON.parse(localStorage.getItem("jxa_user") || "{}").id || fallback; } catch (_) { return fallback; }
    }

    let currentDraftId = "draft_default";
    let currentDraftRevision = null;
    let draftUsesProfile = true;
    function refreshDraftSelector() {
      const sel = document.getElementById("draft-selector");
      if (!sel || !window.JobXApplyResumeStudio) return;
      const store = window.JobXApplyResumeStudio.loadAllDrafts(getActiveUserId());
      if (!store.drafts.length) {
        store.drafts.push({ id: "draft_default", title: "Primary Resume", updatedAt: Date.now(), draft: collectEditorDraft() });
        store.activeDraftId = "draft_default";
        window.JobXApplyResumeStudio.saveAllDrafts(getActiveUserId(), store);
      }
      const active = store.drafts.find(draft => draft.id === store.activeDraftId) || store.drafts[0];
      currentDraftId = active.id;
      currentDraftRevision = active.updatedAt ?? null;
      sel.innerHTML = "";
      store.drafts.forEach(d => {
        const opt = document.createElement("option");
        opt.value = d.id;
        opt.textContent = d.title || d.id;
        if (d.id === currentDraftId) opt.selected = true;
        sel.appendChild(opt);
      });
    }
    function openStoredDraft(target) {
      currentDraftId = target.id;
      currentDraftRevision = target.updatedAt ?? null;
      draftUsesProfile = target.draft?.useProfile !== false;
      customLatexSourceState = typeof target.draft?.customLatexSource === "string" ? target.draft.customLatexSource : "";
      customLatexModifiedState = Boolean(customLatexSourceState);
      currentEditorMode = "fields";
      switchEditorMode("fields");
      const norm = Engine.normalizeProfileToResume(draftUsesProfile ? activeUserProfile : {}, target.draft || {}, { templateId: target.draft?.templateId });
      applyNormalizedToEditor(norm);
      undoStack.length = 0;
      redoStack.length = 0;
      lastSnapshotJson = JSON.stringify(collectEditorDraft());
      updatePreview();
    }

    function onSwitchDraft(id) {
      if (!window.JobXApplyResumeStudio || id === currentDraftId) return;
      if (!saveResumeDraft(false)) {
        document.getElementById("draft-selector").value = currentDraftId;
        return;
      }
      const store = window.JobXApplyResumeStudio.loadAllDrafts(getActiveUserId());
      const target = store.drafts.find(d => d.id === id);
      if (!target) return;
      store.activeDraftId = id;
      if (!window.JobXApplyResumeStudio.saveAllDrafts(getActiveUserId(), store)) {
        document.getElementById("draft-selector").value = currentDraftId;
        return;
      }
      openStoredDraft(target);
    }

    function renderGeneratedResumesList() {
      const list = document.getElementById("generated-resumes-list");
      const store = window.JobXApplyResumeStudio.loadAllDrafts(getActiveUserId());
      list.replaceChildren();
      for (const entry of store.drafts) {
        const card = document.createElement("div");
        card.className = "cd";
        const name = document.createElement("h3");
        name.textContent = entry.title || "Resume draft";
        const open = document.createElement("button");
        open.type = "button";
        open.className = "jxa-btn-pill jxa-btn-secondary";
        open.textContent = "Open draft";
        open.onclick = () => {
          onSwitchDraft(entry.id);
          if (currentDraftId !== entry.id) return;
          switchResumeTopTab("create");
          showEditorWorkspace();
        };
        card.append(name, open);
        list.append(card);
      }
    }

    function createNewDraft() {
      if (!window.JobXApplyResumeStudio) return;
      const title = prompt("New resume draft title:", "Targeted Resume");
      if (!title || !title.trim()) return;
      const store = window.JobXApplyResumeStudio.loadAllDrafts(getActiveUserId());
      const id = "draft_" + Date.now();
      store.drafts.push({ id, title: title.trim(), updatedAt: Date.now(), draft: collectEditorDraft() });
      store.activeDraftId = id;
      window.JobXApplyResumeStudio.saveAllDrafts(getActiveUserId(), store);
      refreshDraftSelector();
    }
    function duplicateCurrentDraft() {
      if (!window.JobXApplyResumeStudio) return;
      const store = window.JobXApplyResumeStudio.loadAllDrafts(getActiveUserId());
      const id = "draft_" + Date.now();
      const cur = store.drafts.find(d => d.id === currentDraftId);
      store.drafts.push({ id, title: ((cur && cur.title) || "Resume") + " (Copy)", updatedAt: Date.now(), draft: collectEditorDraft() });
      store.activeDraftId = id;
      window.JobXApplyResumeStudio.saveAllDrafts(getActiveUserId(), store);
      refreshDraftSelector();
    }
    function renameCurrentDraft() {
      if (!window.JobXApplyResumeStudio) return;
      const store = window.JobXApplyResumeStudio.loadAllDrafts(getActiveUserId());
      const cur = store.drafts.find(d => d.id === currentDraftId);
      if (!cur) return;
      const next = prompt("Rename draft:", cur.title);
      if (next && next.trim()) {
        cur.title = next.trim();
        if (window.JobXApplyResumeStudio.saveAllDrafts(getActiveUserId(), store)) {
          const selected = document.getElementById("draft-selector").selectedOptions[0];
          if (selected) selected.textContent = cur.title;
        }
      }
    }
    function deleteCurrentDraft() {
      if (!window.JobXApplyResumeStudio) return;
      const store = window.JobXApplyResumeStudio.loadAllDrafts(getActiveUserId());
      if (store.drafts.length <= 1) { alert("Cannot delete the only remaining draft."); return; }
      if ((store.drafts.find(draft => draft.id === currentDraftId)?.updatedAt ?? null) !== currentDraftRevision) {
        showToast("This draft changed in another tab. Reopen it before deleting.", "error");
        return;
      }
      if (!confirm("Delete this resume draft?")) return;
      store.drafts = store.drafts.filter(d => d.id !== currentDraftId);
      store.activeDraftId = store.drafts[0].id;
      window.JobXApplyResumeStudio.saveAllDrafts(getActiveUserId(), store);
      refreshDraftSelector();
      openStoredDraft(store.drafts[0]);
    }

    function createRowDeleteBtn(onClickFn) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = "Remove";
      btn.style.cssText = "background:rgba(239,68,68,0.12);border:1px solid rgba(239,68,68,0.3);color:#f87171;font-size:10px;padding:3px 8px;border-radius:5px;cursor:pointer;";
      btn.onclick = () => { onClickFn(); markUnsavedAndUpdate(); };
      return btn;
    }

    const editorRecordSources = new WeakMap();

    function addExperienceRow(exp = {}) {
      const list = document.getElementById("experience-list");
      if (!list) return;
      const row = document.createElement("div");
      row.className = "experience-item";
      if (exp.id) row.dataset.recordId = exp.id;
      editorRecordSources.set(row, exp);
      row.style.cssText = "padding:10px;margin-bottom:10px;border:1px solid #E3E8EE;border-radius:8px;background:#F8FAFC;";
      row.innerHTML = `
        <div class="cf">
          <div class="fg"><label>Job Title / Role</label><input type="text" data-f="role" placeholder="e.g. Listing Partner / Backend Developer"></div>
          <div class="fg"><label>Organization</label><input type="text" data-f="organization" placeholder="e.g. Example Systems"></div>
          <div class="fg"><label>Employment Type</label>
            <select data-f="employmentType">
              <option value="">Unspecified</option>
              <option value="Full-time">Full-time</option>
              <option value="Internship">Internship</option>
              <option value="Freelance">Freelance</option>
              <option value="Part-time">Part-time</option>
              <option value="Apprenticeship">Apprenticeship</option>
            </select>
          </div>
          <div class="fg"><label>Start Date</label><input type="text" data-f="startDate" placeholder="Jul 2023"></div>
          <div class="fg"><label>End Date</label><input type="text" data-f="endDate" placeholder="Present or Jun 2025"></div>
          <div class="fg cf-full"><label>Responsibilities &amp; Achievements (one bullet per line)</label><textarea data-f="bullets" rows="3" placeholder="- Designed REST APIs..."></textarea></div>
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:6px;">
          <label style="font-size:11px;display:flex;align-items:center;gap:6px;cursor:pointer;"><input type="checkbox" data-f="selected" checked> Include in resume</label>
        </div>
      `;
      row.querySelector('[data-f="role"]').value = exp.role || exp.position || "";
      row.querySelector('[data-f="organization"]').value = exp.organization || exp.company || "";
      row.querySelector('[data-f="employmentType"]').value = exp.employmentType || "";
      row.querySelector('[data-f="startDate"]').value = exp.startDate || "";
      row.querySelector('[data-f="endDate"]').value = exp.current ? "Present" : (exp.endDate || "");
      row.querySelector('[data-f="bullets"]').value = Array.isArray(exp.bullets) ? exp.bullets.join("\n") : (exp.summary || "");
      row.querySelector('[data-f="selected"]').checked = exp.selected !== false;
      attachRowControls(row, list);
      list.appendChild(row);
    }

    function addEducationRow(edu = {}) {
      const list = document.getElementById("education-list");
      if (!list) return;
      const row = document.createElement("div");
      row.className = "education-item";
      if (edu.id) row.dataset.recordId = edu.id;
      editorRecordSources.set(row, edu);
      row.style.cssText = "padding:10px;margin-bottom:10px;border:1px solid #E3E8EE;border-radius:8px;background:#F8FAFC;";
      row.innerHTML = `
        <div class="cf">
          <div class="fg"><label>Qualification / Degree</label><input type="text" data-f="degree" placeholder="e.g. B.Tech, CSE / SSC (Class 10)"></div>
          <div class="fg"><label>Institution / School</label><input type="text" data-f="institution" placeholder="e.g. Example Institute of Technology"></div>
          <div class="fg"><label>Start Year</label><input type="text" data-f="startDate" placeholder="2022"></div>
          <div class="fg"><label>Graduation or End Date</label><input type="text" data-f="endDate" placeholder="2026"></div>
          <div class="fg"><label>Board or University</label><input type="text" data-f="board"></div>
          <div class="fg"><label><input type="checkbox" data-f="pursuing"> Currently pursuing</label></div>
          <div class="fg cf-full"><label>Grade (CGPA / Percentage)</label><input type="text" data-f="grade" placeholder="CGPA: 8.7/10 or 91%"></div>
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:6px;">
          <label style="font-size:11px;display:flex;align-items:center;gap:6px;cursor:pointer;"><input type="checkbox" data-f="selected" checked> Include in resume</label>
        </div>
      `;
      row.querySelector('[data-f="degree"]').value = edu.degree || edu.area || "";
      row.querySelector('[data-f="institution"]').value = edu.institution || edu.school || "";
      row.querySelector('[data-f="startDate"]').value = edu.startDate || "";
      row.querySelector('[data-f="endDate"]').value = edu.endDate || edu.year || "";
      row.querySelector('[data-f="board"]').value = edu.board || "";
      row.querySelector('[data-f="pursuing"]').checked = Boolean(edu.pursuing);
      row.querySelector('[data-f="grade"]').value = edu.grade || edu.cgpa || "";
      row.querySelector('[data-f="selected"]').checked = edu.selected !== false;
      attachRowControls(row, list);
      list.appendChild(row);
    }

    function addProjectRow(proj = {}) {
      const list = document.getElementById("projects-list");
      if (!list) return;
      const row = document.createElement("div");
      row.className = "project-item";
      if (proj.id) row.dataset.recordId = proj.id;
      editorRecordSources.set(row, proj);
      row.style.cssText = "padding:10px;margin-bottom:10px;border:1px solid #E3E8EE;border-radius:8px;background:#F8FAFC;";
      row.innerHTML = `
        <div class="cf">
          <div class="fg"><label>Project Name</label><input type="text" data-f="name" placeholder="Task Manager -- REST API"></div>
          <div class="fg"><label>Project Date or Duration</label><input type="text" data-f="duration" placeholder="e.g. Mar–May 2025"></div>
          <div class="fg"><label>Technologies</label><input type="text" data-f="technologies" placeholder="Java, PostgreSQL, Docker"></div>
          <div class="fg"><label>Live / Demo URL</label><input type="url" data-f="liveUrl" placeholder="https://..."></div>
          <div class="fg"><label>GitHub URL</label><input type="url" data-f="githubUrl" placeholder="https://github.com/..."></div>
          <div class="fg cf-full"><label>Implementation &amp; Outcomes (one bullet per line)</label><textarea data-f="bullets" rows="2" placeholder="- Built a Java and PostgreSQL service..."></textarea></div>
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:6px;">
          <label style="font-size:11px;display:flex;align-items:center;gap:6px;cursor:pointer;"><input type="checkbox" data-f="selected" checked> Include in resume</label>
        </div>
      `;
      row.querySelector('[data-f="name"]').value = proj.name || "";
      row.querySelector('[data-f="technologies"]').value = Array.isArray(proj.technologies) ? proj.technologies.join(", ") : (proj.tech || "");
      row.querySelector('[data-f="duration"]').value = proj.duration || "";
      row.querySelector('[data-f="liveUrl"]').value = proj.liveUrl || "";
      row.querySelector('[data-f="githubUrl"]').value = proj.githubUrl || "";
      row.querySelector('[data-f="bullets"]').value = Array.isArray(proj.bullets) ? proj.bullets.join("\n") : (proj.summary || "");
      row.querySelector('[data-f="selected"]').checked = proj.selected !== false;
      attachRowControls(row, list);
      list.appendChild(row);
    }

    function addCertificationRow(cert = {}) {
      const list = document.getElementById("certifications-list");
      if (!list) return;
      const row = document.createElement("div");
      row.className = "cert-item";
      editorRecordSources.set(row, cert);
      row.style.cssText = "padding:10px;margin-bottom:8px;border:1px solid #E3E8EE;border-radius:8px;background:#F8FAFC;";
      row.innerHTML = `
        <div class="cf">
          <div class="fg"><label>Certification Name</label><input type="text" data-f="name" placeholder="Cloud Foundations Certificate"></div>
          <div class="fg"><label>Issuing Organization</label><input type="text" data-f="issuer" placeholder="AWS / Coursera"></div>
          <div class="fg"><label>Issue Date</label><input type="text" data-f="issueDate" placeholder="2025"></div>
          <div class="fg"><label>Credential URL</label><input type="url" data-f="credentialUrl" placeholder="https://..."></div>
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:6px;">
          <label style="font-size:11px;display:flex;align-items:center;gap:6px;cursor:pointer;"><input type="checkbox" data-f="selected" checked> Include in resume</label>
        </div>
      `;
      row.querySelector('[data-f="name"]').value = cert.name || "";
      row.querySelector('[data-f="issuer"]').value = cert.issuer || "";
      row.querySelector('[data-f="issueDate"]').value = cert.issueDate || "";
      row.querySelector('[data-f="credentialUrl"]').value = cert.credentialUrl || "";
      row.querySelector('[data-f="selected"]').checked = cert.selected !== false;
      attachRowControls(row, list);
      list.appendChild(row);
    }

    function renderSectionVisibilityControls(order, visMap) {
      const wrap = document.getElementById("section-visibility-controls");
      if (!wrap) return;
      sectionOrderState = Array.isArray(order) && order.length ? [...order] : [...sectionOrderState];
      const labels = {
        summary: "Summary", education: "Education", experience: "Experience",
        projects: "Projects", skills: "Skills", certifications: "Certifications",
        achievements: "Achievements", additional: "Additional Info", languages: "Languages"
      };
      customSectionsState.forEach(cs => { labels[cs.id] = cs.title; });
      wrap.innerHTML = "";
      sectionOrderState.forEach((sec, idx) => {
        const pill = document.createElement("div");
        pill.style.cssText = "display:inline-flex;align-items:center;gap:4px;background:#F8FAFC;padding:4px 7px;border-radius:6px;border:1px solid #E3E8EE;";
        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.setAttribute("aria-label", `Include ${labels[sec] || sec}`);
        cb.checked = visMap[sec] !== false;
        cb.onchange = () => { sectionVisibilityState[sec] = cb.checked; markUnsavedAndUpdate(); };
        pill.appendChild(cb);
        pill.appendChild(document.createTextNode(labels[sec] || sec));
        const up = document.createElement("button");
        up.type = "button"; up.textContent = "↑"; up.title = "Move section up";
        up.style.cssText = "background:none;border:none;color:#5F7089;cursor:pointer;font-size:11px;padding:0 2px;";
        up.onclick = () => {
          if (idx > 0) {
            const tmp = sectionOrderState[idx - 1]; sectionOrderState[idx - 1] = sectionOrderState[idx]; sectionOrderState[idx] = tmp;
            renderSectionVisibilityControls(sectionOrderState, sectionVisibilityState);
            markUnsavedAndUpdate();
          }
        };
        const dn = document.createElement("button");
        dn.type = "button"; dn.textContent = "↓"; dn.title = "Move section down";
        dn.style.cssText = "background:none;border:none;color:#5F7089;cursor:pointer;font-size:11px;padding:0 2px;";
        dn.onclick = () => {
          if (idx < sectionOrderState.length - 1) {
            const tmp = sectionOrderState[idx + 1]; sectionOrderState[idx + 1] = sectionOrderState[idx]; sectionOrderState[idx] = tmp;
            renderSectionVisibilityControls(sectionOrderState, sectionVisibilityState);
            markUnsavedAndUpdate();
          }
        };
        const pb = document.createElement("button");
        pb.type = "button"; pb.textContent = manualPageBreaksState[sec] ? "PB✓" : "PB"; pb.title = "Toggle manual page break before section";
        pb.style.cssText = "background:" + (manualPageBreaksState[sec] ? "#E3E8EE" : "transparent") + ";border:1px solid #E3E8EE;color:#635BFF;cursor:pointer;font-size:9px;padding:1px 4px;border-radius:3px;";
        pb.onclick = () => {
          manualPageBreaksState[sec] = !manualPageBreaksState[sec];
          renderSectionVisibilityControls(sectionOrderState, sectionVisibilityState);
          markUnsavedAndUpdate();
        };
        pill.appendChild(up); pill.appendChild(dn); pill.appendChild(pb);
        wrap.appendChild(pill);
      });
    }

    function collectEditorDraft() {
      const experience = Array.from(document.querySelectorAll("#experience-list .experience-item")).map(r => ({
        ...editorRecordSources.get(r),
        role: r.querySelector('[data-f="role"]').value.trim(),
        organization: r.querySelector('[data-f="organization"]').value.trim(),
        employmentType: r.querySelector('[data-f="employmentType"]').value,
        startDate: r.querySelector('[data-f="startDate"]').value.trim(),
        endDate: r.querySelector('[data-f="endDate"]').value.trim(),
        current: /^present$/i.test(r.querySelector('[data-f="endDate"]').value.trim()),
        bullets: r.querySelector('[data-f="bullets"]').value,
        selected: r.querySelector('[data-f="selected"]').checked
      }));
      const education = Array.from(document.querySelectorAll("#education-list .education-item")).map(r => ({
        ...editorRecordSources.get(r),
        degree: r.querySelector('[data-f="degree"]').value.trim(),
        institution: r.querySelector('[data-f="institution"]').value.trim(),
        startDate: r.querySelector('[data-f="startDate"]').value.trim(),
        endDate: r.querySelector('[data-f="endDate"]').value.trim(),
        grade: r.querySelector('[data-f="grade"]').value.trim(),
        board: r.querySelector('[data-f="board"]').value.trim(),
        pursuing: r.querySelector('[data-f="pursuing"]').checked,
        selected: r.querySelector('[data-f="selected"]').checked
      }));
      const projects = Array.from(document.querySelectorAll("#projects-list .project-item")).map(r => ({
        ...editorRecordSources.get(r),
        name: r.querySelector('[data-f="name"]').value.trim(),
        technologies: r.querySelector('[data-f="technologies"]').value.trim(),
        duration: r.querySelector('[data-f="duration"]').value.trim(),
        liveUrl: r.querySelector('[data-f="liveUrl"]').value.trim(),
        githubUrl: r.querySelector('[data-f="githubUrl"]').value.trim(),
        bullets: r.querySelector('[data-f="bullets"]').value,
        description: "",
        selected: r.querySelector('[data-f="selected"]').checked
      }));
      const certifications = Array.from(document.querySelectorAll("#certifications-list .cert-item")).map(r => ({
        ...editorRecordSources.get(r),
        name: r.querySelector('[data-f="name"]').value.trim(),
        issuer: r.querySelector('[data-f="issuer"]').value.trim(),
        issueDate: r.querySelector('[data-f="issueDate"]').value.trim(),
        credentialUrl: r.querySelector('[data-f="credentialUrl"]').value.trim(),
        selected: r.querySelector('[data-f="selected"]').checked
      }));

      const rawSkills = document.getElementById("res-skills")?.value || "";
      let skillsPayload = rawSkills;
      if (rawSkills.includes(":")) {
        const groups = rawSkills.split("\n").map(line => {
          const idx = line.indexOf(":");
          if (idx > 0) return { category: line.slice(0, idx).trim(), items: line.slice(idx + 1).split(",").map(s => s.trim()).filter(Boolean) };
          return line.trim() ? { category: "Skills", items: line.split(",").map(s => s.trim()).filter(Boolean) } : null;
        }).filter(Boolean);
        if (groups.length) skillsPayload = groups;
      }

      return {
        useProfile: draftUsesProfile,
        customLatexSource: customLatexModifiedState ? customLatexSourceState : undefined,
        templateId: document.getElementById("res-template-id")?.value || "F01",
        careerLevel: document.getElementById("res-experience-level")?.value || "",
        targetRole: document.getElementById("res-title")?.value.trim() || "",
        experienceCategory: document.getElementById("res-experience-category")?.value || "",
        roleId: window.JXA_ResumeIntelligence.resolve(document.getElementById("res-title")?.value)?.id || null,
        fullName: document.getElementById("res-name")?.value.trim() || "",
        headline: document.getElementById("res-headline")?.value.trim() || "",
        headerMetadata: document.getElementById("res-header-metadata")?.value || "",
        email: document.getElementById("res-email")?.value.trim() || "",
        phone: document.getElementById("res-phone")?.value.trim() || "",
        location: document.getElementById("res-location")?.value.trim() || "",
        linkedinUrl: document.getElementById("res-linkedin")?.value.trim() || "",
        githubUrl: document.getElementById("res-github")?.value.trim() || "",
        portfolioUrl: document.getElementById("res-portfolio")?.value.trim() || "",
        summary: document.getElementById("res-summary")?.value || "",
        skillGroups: Array.isArray(skillsPayload) ? skillsPayload : undefined,
        skills: Array.isArray(skillsPayload) ? undefined : skillsPayload,
        experience,
        education,
        projects,
        certifications,
        languages: document.getElementById("res-languages")?.value.trim() || "",
        achievements: document.getElementById("res-achievements")?.value || "",
        additionalInformation: (document.getElementById("res-additional")?.value || "").split("\n").map(s => s.trim()).filter(Boolean),
        sectionVisibility: { ...sectionVisibilityState },
        sectionOrder: sectionOrderState.length ? [...sectionOrderState] : undefined,
        customSections: customSectionsState.map(cs => ({ ...cs })),
        manualPageBreaks: { ...manualPageBreaksState },
        layout: { ...layoutSettingsState }
      };
    }

    function applyNormalizedToEditor(norm) {
      document.getElementById("res-header-metadata").value = (norm.contact.headerMetadata || []).join("\n");
      document.getElementById("res-template-id").value = norm.templateId || "F01";
      document.getElementById("res-name").value = norm.contact.fullName || "";
      document.getElementById("res-headline").value = norm.professional.headline || "";
      document.getElementById("res-title").value = norm.professional.targetRole || "";
      document.getElementById("res-experience-category").value = norm.professional.experienceCategory || "";
      document.getElementById("res-email").value = norm.contact.email || "";
      document.getElementById("res-phone").value = norm.contact.phone || "";
      document.getElementById("res-location").value = norm.contact.location || "";
      const ln = (norm.contact.links || []).find(l => l.type === "linkedin");
      const gh = (norm.contact.links || []).find(l => l.type === "github");
      const pf = (norm.contact.links || []).find(l => l.type === "portfolio");
      document.getElementById("res-linkedin").value = ln ? ln.url : "";
      document.getElementById("res-github").value = gh ? gh.url : "";
      document.getElementById("res-portfolio").value = pf ? pf.url : "";
      document.getElementById("res-summary").value = norm.professional.summary || "";
      const sg = norm.skillGroups || [];
      document.getElementById("res-skills").value = (sg.length === 1 && sg[0].category === "Skills")
        ? sg[0].items.join(", ")
        : sg.map(g => `${g.category}: ${g.items.join(", ")}`).join("\n");
      customSectionsState = Array.isArray(norm.customSections) ? norm.customSections.map(cs => ({ ...cs })) : [];
      sectionOrderState = Array.isArray(norm.sectionOrder) ? [...norm.sectionOrder] : [];
      manualPageBreaksState = norm.manualPageBreaks ? { ...norm.manualPageBreaks } : {};
      renderCustomSections();

      document.getElementById("experience-list").innerHTML = "";
      (norm.experience || []).forEach(addExperienceRow);
      document.getElementById("education-list").innerHTML = "";
      (norm.education || []).forEach(addEducationRow);
      document.getElementById("projects-list").innerHTML = "";
      (norm.projects || []).forEach(addProjectRow);
      document.getElementById("certifications-list").innerHTML = "";
      (norm.certifications || []).forEach(addCertificationRow);

      document.getElementById("res-languages").value = (norm.languages || []).map(l => l.proficiency ? `${l.name} (${l.proficiency})` : l.name).join(", ");
      document.getElementById("res-achievements").value = (norm.achievements || []).join("\n");
      document.getElementById("res-additional").value = (norm.additionalInformation || []).join("\n");

      sectionVisibilityState = { ...(norm.sectionVisibility || {}) };
      renderSectionVisibilityControls(norm.sectionOrder || [], sectionVisibilityState);

      const recBadge = document.getElementById("career-rec-badge");
      const cc = norm.professional.careerClassification;
      if (recBadge && cc) recBadge.textContent = `Recommended: ${cc.recommendedLevel}`;
    }

    function updatePreview() {
      if (!Engine) return;
      const draft = collectEditorDraft();
      const tplId = draft.templateId || "F01";
      const norm = Engine.normalizeProfileToResume(draftUsesProfile ? activeUserProfile : {}, draft, {
        templateId: tplId,
        careerLevel: draft.careerLevel,
        targetRole: draft.targetRole
      });
      const previousDocument = currentNormalized && JSON.stringify(currentNormalized);
      currentNormalized = norm;
      const myRev = previousDocument === JSON.stringify(norm) ? previewRevisionCounter : ++previewRevisionCounter;
      document.dispatchEvent(new CustomEvent("jxa:resume-model", { detail: { model: norm, revision: myRev } }));
      const tplObj = Engine.routeTemplate({ explicitTemplateId: tplId });
      const adaptive = Engine.computeAdaptiveLayout ? Engine.computeAdaptiveLayout(norm, tplObj, norm.layout) : null;
      const dPill = document.getElementById("preview-density-pill");
      if (dPill && adaptive) dPill.textContent = `${adaptive.densityClass} · ${adaptive.layout.bodySizePt} pt · ${adaptive.estimatedPages} ${adaptive.estimatedPages === 1 ? "page" : "pages"}`;
      const compBox = document.getElementById("completeness-assistant-banner");
      if (compBox && adaptive && adaptive.sparseGuidance && adaptive.sparseGuidance.length) {
        compBox.style.display = "block";
        compBox.innerHTML = "<strong>Completeness Assistant:</strong> Your resume is concise. If applicable, add: " +
          adaptive.sparseGuidance.map(g => `<button type="button" data-rb-jump-acc="${g.section}" style="margin:2px 4px;padding:2px 7px;border-radius:4px;border:1px solid #C7D2FE;background:#EDEBFF;color:#635BFF;font-size:10.5px;cursor:pointer;">+ ${Engine.escHtml(g.label)}</button>`).join("");
      } else if (compBox) {
        compBox.style.display = "none";
      }
      if (myRev !== previewRevisionCounter) return;
      const sheet = document.getElementById("live-preview-sheet");
      if (sheet) sheet.innerHTML = Engine.renderResumeHtml(norm, tplId);
      const pill = document.getElementById("preview-tpl-pill");
      if (pill) pill.textContent = tplId;

      const val = Engine.validateNormalizedResume(norm);
      const warnBox = document.getElementById("resume-warnings-banner");
      if (warnBox) {
        if (val.warnings.length > 0) {
          warnBox.style.display = "block";
          warnBox.innerHTML = "<strong>Readiness Notices:</strong> " + val.warnings.map(w => Engine.escHtml(w.message)).join(" &bull; ");
        } else {
          warnBox.style.display = "none";
        }
      }
      fitPreview();
    }

    function markUnsavedAndUpdate() {
      setSyncBadge("unsaved", "Unsaved Resume Changes");
      document.dispatchEvent(new Event("jxa:resume-edit-pending"));
      clearTimeout(previewDebounceTimer);
      previewDebounceTimer = setTimeout(updatePreview, 80);
    }

    function saveResumeDraft(showFeedback) {
      try {
        const draft = collectEditorDraft();
        if (window.JobXApplyResumeStudio) {
          const st = window.JobXApplyResumeStudio.loadAllDrafts(getActiveUserId());
          const idx = st.drafts.findIndex(d => d.id === currentDraftId);
          const found = st.drafts[idx];
          if ((found?.updatedAt ?? null) !== currentDraftRevision) {
            setSyncBadge("error", "Draft changed in another tab");
            if (typeof showToast === "function") showToast("This draft changed in another tab. Duplicate it to keep these edits.", "error");
            return false;
          }
          const revision = Math.max(Date.now(), (currentDraftRevision || 0) + 1);
          if (found) { found.draft = draft; found.updatedAt = revision; }
          else st.drafts.push({ id: currentDraftId, title: "Primary Resume", updatedAt: revision, draft });
          if (!window.JobXApplyResumeStudio.saveAllDrafts(getActiveUserId(), st)) throw new Error("Draft storage unavailable");
          currentDraftRevision = revision;
        }
        localStorage.setItem(getDraftStorageKey(), JSON.stringify({
          id: currentDraftId,
          savedAt: Date.now(),
          profileRevision: activeProfileRevision,
          draft
        }));
        setSyncBadge("synced", "Draft Saved Locally");
        if (showFeedback && typeof showToast === "function") showToast("Resume draft saved locally.", "success");
        return true;
      } catch (e) {
        setSyncBadge("error", "Draft Save Failed");
        return false;
      }
    }

    async function reviewAvailableProfileRecords() {
      const panel = document.getElementById("profile-record-review");
      const draftId = currentDraftId;
      panel.hidden = false;
      panel.textContent = "Checking Career Profile records…";
      const state = await window.CareerBridgeSync.loadProfile();
      if (draftId !== currentDraftId) { panel.hidden = true; return; }
      const draft = collectEditorDraft();
      const profile = Engine.normalizeProfileToResume(state?.profile || {});
      const groups = {
        experience: [addExperienceRow, row => [row.role, row.organization, row.startDate].filter(Boolean).join(" · ")],
        education: [addEducationRow, row => [row.degree, row.institution].filter(Boolean).join(" · ")],
        projects: [addProjectRow, row => row.name],
        certifications: [addCertificationRow, row => [row.name, row.issuer].filter(Boolean).join(" · ")]
      };
      panel.replaceChildren();
      const note = document.createElement("p");
      note.textContent = "Include confirmed records in this draft. Career Profile and other drafts keep their existing data.";
      panel.append(note);
      for (const [section, [add, describe]] of Object.entries(groups)) {
        for (const row of profile[section].filter(row => row.selected !== false)) {
          if (draft[section].some(item => item.id === row.id || describe(item).toLowerCase() === describe(row).toLowerCase())) continue;
          const line = document.createElement("p");
          const include = document.createElement("button");
          include.type = "button";
          include.className = "editor-utility";
          include.textContent = "Include in this draft";
          include.onclick = () => {
            const current = collectEditorDraft();
            if (draftId !== currentDraftId || current[section].some(item => item.id === row.id || describe(item).toLowerCase() === describe(row).toLowerCase())) {
              line.textContent = "The draft changed. Review its profile records again.";
              return;
            }
            add(row);
            line.textContent = "Included: " + describe(row);
            markUnsavedAndUpdate();
          };
          line.append(document.createTextNode(describe(row) + " "), include);
          panel.append(line);
        }
      }
      if (panel.childElementCount === 1) note.textContent = "No additional selected profile records were found.";
    }

    async function refreshFromProfile() {
      const draftId = currentDraftId;
      try {
        setSyncBadge("profile_updated", "Refreshing...");
        const state = await window.CareerBridgeSync.loadProfile();
        if (draftId !== currentDraftId) return;
        if (!state?.profile || !Object.keys(state.profile).length) {
          setSyncBadge("error", "Career Profile unavailable");
          return;
        }
        activeUserProfile = state.profile;
        activeProfileRevision = state?.updatedAt || state?.version || Date.now();
        const curDraft = collectEditorDraft();
        const fresh = Engine.normalizeProfileToResume(activeUserProfile);
        const merged = { ...curDraft };
        for (const field of ["experience", "education", "projects", "certifications", "additionalInformation"]) {
          if (!merged[field].length && fresh[field].length) merged[field] = fresh[field];
        }
        for (const field of ["fullName", "email", "phone", "location"]) {
          if (!merged[field]) merged[field] = fresh.contact[field];
        }
        for (const type of ["linkedin", "github", "portfolio"]) {
          if (!merged[type + "Url"]) merged[type + "Url"] = fresh.contact.links.find(link => link.type === type)?.url;
        }
        for (const field of ["summary", "headline", "targetRole"]) {
          if (!merged[field]) merged[field] = fresh.professional[field];
        }
        for (const field of ["achievements", "languages", "customSections"]) {
          if (!merged[field].length) merged[field] = fresh[field];
        }
        if (!merged.skills && !merged.skillGroups?.length) merged.skillGroups = fresh.skillGroups;
        const normalized = Engine.normalizeProfileToResume({}, merged, { templateId: merged.templateId });
        applyNormalizedToEditor(normalized);
        markUnsavedAndUpdate();
        if (typeof showToast === "function") showToast("Checked for missing profile details. Review the draft before saving.", "success");
      } catch (e) {
        setSyncBadge("error", "Sync Failed");
      }
    }

    function resetSectionToProfile(section) {
      const fresh = Engine.normalizeProfileToResume(activeUserProfile, {}, {
        templateId: document.getElementById("res-template-id")?.value || "F01"
      });
      if (section === "summary") document.getElementById("res-summary").value = fresh.professional.summary || "";
      if (section === "skills") document.getElementById("res-skills").value = (fresh.skillGroups || []).map(g => `${g.category}: ${g.items.join(", ")}`).join("\n");
      if (section === "experience") { document.getElementById("experience-list").innerHTML = ""; fresh.experience.forEach(addExperienceRow); }
      if (section === "education") { document.getElementById("education-list").innerHTML = ""; fresh.education.forEach(addEducationRow); }
      if (section === "projects") { document.getElementById("projects-list").innerHTML = ""; fresh.projects.forEach(addProjectRow); }
      if (section === "certifications") { document.getElementById("certifications-list").innerHTML = ""; fresh.certifications.forEach(addCertificationRow); }
      markUnsavedAndUpdate();
    }

    function onEditorTemplateChange() {
      markUnsavedAndUpdate();
    }

    function onEditorCareerChange() {
      const lvl = document.getElementById("res-experience-level").value;
      if (!lvl) { markUnsavedAndUpdate(); return; }
      const curTpl = Engine.routeTemplate({ explicitTemplateId: document.getElementById("res-template-id").value });
      const variant = (lvl === "experienced") ? "experienced" : "fresher";
      const routed = curTpl.collection === "professional" ? curTpl : Engine.routeTemplate({ designFamily: curTpl.designFamily, careerVariant: variant });
      document.getElementById("res-template-id").value = routed.id;
      markUnsavedAndUpdate();
    }

    const FREE_RESUME_TPLS = new Set(["F01", "E01", ...Object.keys(Engine?.TEMPLATE_REGISTRY || {}).filter(id => /^J(?:0[1-9]|10)$/.test(id))]);

    function resolveIntakeTemplateId() {
      const raw = document.getElementById("intake-template")?.value || "auto";
      const lvl = document.getElementById("intake-experience")?.value || "fresher";
      const variant = (lvl === "experienced") ? "experienced" : "fresher";
      if (raw === "auto") {
        if (Engine && typeof Engine.routeTemplate === "function") {
          return Engine.recommendProfessionalTemplate(document.getElementById("intake-role")?.value || activeUserProfile?.targetRole, variant).id;
        }
        return variant === "experienced" ? "E01" : "F01";
      }
      return raw;
    }

    function updateIntakeTemplateHint() {
      const hint = document.getElementById("intake-tpl-resolved-hint");
      const template = Engine.TEMPLATE_REGISTRY[resolveIntakeTemplateId()];
      if (hint && template) hint.textContent = `Selected: ${template.name.replace(/ \(.*\)$/, "")} · ${FREE_RESUME_TPLS.has(template.id) ? "Free" : "Pro"}${template.description ? ` · ${template.description}` : ""}`;
    }

    function jumpToResumeSection(select) {
      const section = document.getElementById(select.value);
      if (!section) return;
      for (const other of document.querySelectorAll("#mode-fields-pane > .accordion-section.open")) {
        if (other !== section) toggleAccordion(other.id);
      }
      if (!section.classList.contains("open")) toggleAccordion(section.id);
      section.querySelector(".accordion-header").focus({ preventScroll: true });
      section.scrollIntoView({ block: "start" });
      select.value = "";
    }

    function renderIntakeTemplateGallery() {
      const sel = document.getElementById("intake-template");
      if (!sel || !Engine || !Engine.TEMPLATE_REGISTRY) {
        updateIntakeTemplateHint();
        return;
      }
      const prev = sel.value || "auto";
      const opts = ['<option value="auto">Recommended for your role and career stage</option>'];
      const templates = Object.values(Engine.TEMPLATE_REGISTRY).sort((a, b) => Number(b.collection === "professional") - Number(a.collection === "professional"));
      templates.forEach(tpl => {
        const isFree = FREE_RESUME_TPLS.has(tpl.id);
        const variantLabel = tpl.careerVariant === "experienced" ? "Experienced" : "Fresher";
        opts.push(`<option value="${tpl.id}">${tpl.id} — ${Engine.escHtml(tpl.name)} (${variantLabel} · ${isFree ? "Free" : "Pro"})</option>`);
      });
      sel.innerHTML = opts.join("");
      sel.value = prev;
      if (!sel.value) sel.value = "auto";
      updateIntakeTemplateHint();

      const gallery = document.getElementById("resume-template-gallery");
      gallery.replaceChildren();
      for (const template of templates) {
        const isFree = FREE_RESUME_TPLS.has(template.id);
        const variantLabel = template.careerVariant === "experienced" ? "Experienced" : "Fresher";
        const card = document.createElement("button");
        card.type = "button";
        card.className = "studio-template-card";
        card.dataset.templateId = template.id;
        card.dataset.careerVariant = template.careerVariant;
        card.innerHTML = `
          <div class="studio-template-thumb" aria-hidden="true">${template.thumbnail ? `<img src="${template.thumbnail}" alt="" loading="lazy" width="132" height="187" style="width:100%;height:100%;object-fit:contain;">` : '<b></b><i></i><i></i><i></i>'}</div>
          <strong>${Engine.escHtml(template.name.replace(/ \(.*\)$/, ""))}</strong>
          <small class="studio-template-tier${isFree ? " free" : ""}">${variantLabel} · ${isFree ? "Free" : "Pro"}</small>`;
        card.addEventListener("click", () => {
          if (template.collection !== "professional") document.getElementById("intake-experience").value = template.careerVariant;
          sel.value = template.id;
          onIntakeTemplateChange();
        });
        gallery.append(card);
      }
      updateIntakeTemplateSelection();
    }

    function updateIntakeTemplateSelection() {
      const selected = resolveIntakeTemplateId();
      for (const card of document.querySelectorAll("#resume-template-gallery button")) {
        card.setAttribute("aria-pressed", String(card.dataset.templateId === selected));
      }
    }

    function onIntakeTemplateChange() {
      updateIntakeTemplateHint();
      updateIntakeTemplateSelection();
    }

    function onIntakeCareerChange() {
      if (!Engine) {
        updateIntakeTemplateHint();
        return;
      }
      const sel = document.getElementById("intake-template");
      const lvl = document.getElementById("intake-experience").value;
      const variant = (lvl === "experienced") ? "experienced" : "fresher";
      if (sel && sel.value !== "auto") {
        const curTpl = Engine.routeTemplate({ explicitTemplateId: sel.value });
        const routed = curTpl.collection === "professional" ? curTpl : Engine.routeTemplate({ designFamily: curTpl.designFamily, careerVariant: variant });
        sel.value = routed.id;
      }
      updateIntakeTemplateHint();
      updateIntakeTemplateSelection();
    }

    function showIntakeScreen() {
      document.getElementById("resume-intake-screen").style.display = "flex";
      document.getElementById("resume-builder-app").style.display = "none";
      updateIntakeTemplateSelection();
    }

    function showEditorWorkspace() {
      document.getElementById("resume-intake-screen").style.display = "none";
      document.getElementById("resume-builder-app").style.display = "grid";
      updatePreview();
    }

    function triggerResumeGeneration() {
      const tplId = resolveIntakeTemplateId();
      const lvl = document.getElementById("intake-experience").value;
      const role = document.getElementById("intake-role").value.trim();
      const model = Engine.normalizeProfileToResume(activeUserProfile, {}, { templateId: tplId, careerLevel: lvl, targetRole: role });
      const studio = window.JobXApplyResumeStudio;
      const userId = getActiveUserId();
      const store = studio.loadAllDrafts(userId);
      const id = "draft_" + (crypto.randomUUID?.() || Date.now());
      const level = lvl === "experienced" ? "experienced" : window.JXA_ResumeIntelligence.recommendLevel(model);
      const composition = window.JXA_ResumeReadiness.compose(model, level);
      const authoringState = { templateId: tplId, careerLevel: lvl, targetRole: role || model.professional.targetRole,
        sectionOrder: composition.sectionOrder };
      const entry = { id, title: role || "New resume", updatedAt: Date.now(), draft: authoringState };
      store.drafts.push(entry);
      store.activeDraftId = id;
      if (!studio.saveAllDrafts(userId, store)) {
        showToast("Could not save a new draft. Check available browser storage.", "error");
        return;
      }
      openStoredDraft(entry);
      document.getElementById("res-experience-level").value = lvl;
      saveResumeDraft(false);
      showEditorWorkspace();
    }


    function toggleMenuDropdown(e) {
      if (e) e.stopPropagation();
      const dd = document.getElementById("dropdown-content");
      if (dd) dd.style.display = dd.style.display === "block" ? "none" : "block";
    }
    window.addEventListener("click", (e) => {
      const dd = document.getElementById("dropdown-content");
      if (dd && !e.target.closest("#dropdown-content")) dd.style.display = "none";
    });

    function changeZoom(delta) {
      const container = document.querySelector(".preview-container");
      const sheet = document.getElementById("live-preview-sheet");
      if (!container || !sheet) return;
      const availW = Math.max(1, container.clientWidth - 32);
      const autoScale = Math.min(1.0, Math.max(0.35, availW / 794));
      let cur = userZoomScale !== null ? userZoomScale : autoScale;
      cur = Math.max(0.35, Math.min(1.6, Math.round((cur + delta) * 20) / 20));
      userZoomScale = cur;
      applyZoom(userZoomScale, sheet);
    }
    function resetZoomToFit() { userZoomScale = null; fitPreview(); }
    function applyZoom(scale, sheet) {
      sheet.style.zoom = scale;
      sheet.style.margin = "0 auto";
      const zd = document.getElementById("zoom-display");
      if (zd) zd.textContent = `${Math.round(scale * 100)}%`;
    }
    function fitPreview() {
      const container = document.querySelector(".preview-container");
      const sheet = document.getElementById("live-preview-sheet");
      if (!container || !sheet) return;
      const availW = Math.max(1, container.clientWidth - 32);
      const autoScale = Math.min(1.0, Math.floor((availW / sheet.offsetWidth) * 100) / 100);
      if (container.clientWidth && sheet.offsetWidth) applyZoom(userZoomScale ?? autoScale, sheet);
    }

    let pdfLibrary;
    function loadResumePdfLibrary() {
      if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
      pdfLibrary ||= new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js";
        script.integrity = "sha384-/1qUCSGwTur9vjf/z9lmu/eCUYbpOTgSjmpbMQZ1/CtX2v/WcAIKqRv+U1DUCG6e";
        script.crossOrigin = "anonymous";
        script.onload = () => resolve(window.pdfjsLib);
        script.onerror = () => reject(new Error("PDF validation library unavailable."));
        document.head.appendChild(script);
      }).catch(error => { pdfLibrary = null; throw error; });
      return pdfLibrary;
    }

    async function validateResumeExport(blob, model, revision) {
      const send = (validation, error) => document.dispatchEvent(new CustomEvent("jxa:resume-pdf", {
        detail: { revision, validation, error }
      }));
      try {
        const pdf = await loadResumePdfLibrary();
        pdf.GlobalWorkerOptions.workerSrc = new URL("assets/vendor/pdfjs-3.11.174/pdf.worker.min.js", location.href).href;
        let outside = false, overlap = false, smallestBodyPt = Infinity;
        const file = await window.JXA_LayoutNormalizer.extractDocumentBytes("resume.pdf", await blob.arrayBuffer(), {
          pdf, signal: AbortSignal.timeout(15000),
          inspectPdfPage(page, content) {
            const viewport = page.getViewport({ scale: 1 });
            const boxes = [];
            for (const item of content.items) {
              if (!/[\p{L}\d]/u.test(item.str || "") || !item.transform) continue;
              const [x, y] = viewport.convertToViewportPoint(item.transform[4], item.transform[5]);
              const height = Math.abs(item.transform[3]) || item.height;
              if (!height) continue;
              const box = { x, y, right: x + item.width, height };
              outside ||= x < -2 || box.right > viewport.width + 2 || y - height < -2 || y > viewport.height + 2;
              if (/\p{L}{2}/u.test(item.str)) smallestBodyPt = Math.min(smallestBodyPt, height);
              overlap ||= boxes.some(prev => Math.abs(prev.y - y) > 1 && Math.abs(prev.y - y) < Math.min(prev.height, height) * 0.55 &&
                Math.min(prev.right, box.right) - Math.max(prev.x, box.x) > 3);
              boxes.push(box);
            }
          }
        });
        const snapshot = window.JXA_ResumeReadiness.documentSnapshot(model);
        send(window.JXA_ResumeReadiness.validateDocument(snapshot, {
          text: file.originalText || file.text, links: file.links, geometry: { outside, overlap, smallestBodyPt }
        }));
      } catch (_) {
        send(null, "This export could not be checked. Document checks remain pending.");
      }
    }

    async function exportPDF(saveAsDefault = false) {
      const btn = document.getElementById("btn-export-pdf");
      if (btn.disabled) return;
      const label = btn.querySelector("span");
      const status = document.getElementById("resume-export-status");
      btn.disabled = true;
      label.textContent = "Preparing PDF…";
      const persona = localStorage.getItem("jxa_active_profile_id") || "default";
      const email = localStorage.getItem("jxa_user_email") || "";
      status.textContent = saveAsDefault ? "Generating your default PDF…" : "Generating your PDF. The download will start automatically.";
      delete status.dataset.error;
      try {
        updatePreview();
        const revision = previewRevisionCounter;
        const model = currentNormalized;
        const draft = collectEditorDraft();
        delete draft.customLatexSource;
        const apiBase = window.CareerBridgeSync?.SYNC_API || (typeof SYNC_API !== "undefined" ? SYNC_API : "/api");
        let token = (typeof getEffectiveAuthToken === "function" ? getEffectiveAuthToken() : null) || localStorage.getItem("jxa_token") || "";
        if (typeof ensureFreshAuthToken === "function") {
          try { const fresh = await ensureFreshAuthToken(); if (fresh) token = fresh; } catch (_) {}
        }
        const res = await fetch(`${apiBase}/resume/generate`, {
          method: "POST",
          signal: AbortSignal.timeout(45000),
          headers: {
            "Content-Type": "application/json",
            ...(token ? { "Authorization": `Bearer ${token}` } : {})
          },
          body: JSON.stringify({
            templateId: draft.templateId,
            format: "pdf",
            useProfile: draft.useProfile,
            draft,
            targetRole: draft.targetRole,
            careerLevel: draft.careerLevel
          })
        });
        if (!res.ok) {
          const errJson = await res.json().catch(() => ({}));
          if (res.status === 403 && errJson.code === "QUOTA_EXCEEDED" && window.JobXApplyPaywall) {
            status.textContent = errJson.error || "Monthly PDF export limit reached.";
            status.dataset.error = "true";
            window.JobXApplyPaywall.show({ featureKey: "resume_export", title: "Monthly Resume Export Limit Reached", message: errJson.error });
            return;
          }
          throw new Error(errJson.error || `PDF export failed (${res.status})`);
        }
        const blob = await res.blob();
        const disp = res.headers.get("Content-Disposition") || "";
        const m = disp.match(/filename="([^"]+)"/);
        const filename = m ? m[1] : "Resume.pdf";
        if (saveAsDefault) {
          if (blob.size > 1572864) throw new Error("The PDF is too large to save to the extension. Download it and choose the file in Resumes.");
          const fileData = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result).split(",")[1]);
            reader.onerror = reject;
            reader.readAsDataURL(blob);
          });
          if (revision !== previewRevisionCounter || persona !== (localStorage.getItem("jxa_active_profile_id") || "default") ||
              email !== (localStorage.getItem("jxa_user_email") || "")) {
            throw new Error("The draft or account changed. Review the resume again before saving.");
          }
          const answer = await new Promise(resolve => sendToJobXApplyExtension("jobxapply:saveDefaultResume",
            { email, persona, fileData, fileName: filename }, resolve));
          if (!answer?.ok) throw new Error(answer?.error || "Connect the updated JobXApply extension to save the default resume.");
          status.textContent = "Default resume saved to the connected extension on this device.";
          return;
        }
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        saveResumeDraft(false);
        status.textContent = "PDF download started.";
        void validateResumeExport(blob, model, revision);
      } catch (err) {
        status.textContent = err.name === "TimeoutError"
          ? "PDF generation timed out. Check your downloads before trying again."
          : (err.message || "Could not export PDF.");
        status.dataset.error = "true";
      } finally {
        btn.disabled = false;
        label.textContent = "Export PDF";
      }
    }

    async function copyLatexCode() {
      if (!await canExportLatex()) return;
      if (!currentNormalized) updatePreview();
      const tex = Engine.renderResumeLatex(currentNormalized, currentNormalized.templateId);
      navigator.clipboard.writeText(tex).then(() => {
        if (typeof showToast === "function") showToast("LaTeX source copied to clipboard!", "success");
      });
    }

    async function downloadLatexFile() {
      if (!await canExportLatex()) return;
      if (!currentNormalized) updatePreview();
      const tex = Engine.renderResumeLatex(currentNormalized, currentNormalized.templateId);
      const blob = new Blob([tex], { type: "text/plain" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `resume_${currentNormalized.templateId}.tex`;
      a.click();
      URL.revokeObjectURL(url);
    }

    function exportJSON() {
      if (!currentNormalized) updatePreview();
      const blob = new Blob([JSON.stringify(currentNormalized, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `resume_${currentNormalized.templateId}.json`;
      a.click();
      URL.revokeObjectURL(url);
    }

    document.addEventListener("DOMContentLoaded", async () => {
      const mainNav = document.getElementById("main-nav");
      if (mainNav && typeof renderNav === "function") renderNav(mainNav, "resume-builder.html");

      const pContainer = document.querySelector(".preview-container");
      if (pContainer && window.ResizeObserver) new ResizeObserver(fitPreview).observe(pContainer);
      window.addEventListener("resize", fitPreview);

      const editorCol = document.querySelector(".editor-col");
      if (editorCol) {
        editorCol.addEventListener("input", markUnsavedAndUpdate);
        editorCol.addEventListener("change", markUnsavedAndUpdate);
      }

      const intake = document.getElementById("resume-intake-screen");
      const intakeCareer = document.getElementById("intake-experience");
      const intakeTemplate = document.getElementById("intake-template");
      renderIntakeTemplateGallery();
      let choseCareerOrTemplate = false;
      intake.addEventListener("change", event => {
        if (event.target === intakeCareer || event.target === intakeTemplate) choseCareerOrTemplate = true;
      });
      intake.addEventListener("click", event => {
        if (event.target.closest(".studio-template-card")) choseCareerOrTemplate = true;
      });

      try {
        const state = await window.CareerBridgeSync.loadProfile();
        activeUserProfile = state?.profile || {};
        activeProfileRevision = state?.updatedAt || state?.version || 0;
        setSyncBadge(state?.pending ? "offline" : "synced", state?.pending ? "Local profile changes pending" : "Synced with Profile");
      } catch (e) {
        try {
          const rawLocal = localStorage.getItem("jxa_local_profile");
          if (rawLocal) activeUserProfile = JSON.parse(rawLocal);
          setSyncBadge("offline", "Offline / Local Profile");
        } catch (_) {
          setSyncBadge("error", "Sync Failed");
        }
      }

      let savedDraft = null;
      try {
        const rawDraft = localStorage.getItem(getDraftStorageKey());
        if (rawDraft) savedDraft = JSON.parse(rawDraft);
      } catch (_) {}

      const urlParams = new URLSearchParams(window.location.search);
      const rawTplParam = (urlParams.get("template") || "").trim().toUpperCase();
      const requestedTpl = (rawTplParam && Engine.TEMPLATE_REGISTRY && Object.hasOwn(Engine.TEMPLATE_REGISTRY, rawTplParam)) ? rawTplParam : "";

      const store = window.JobXApplyResumeStudio.loadAllDrafts(getActiveUserId());
      const storedActive = store.drafts.find(entry => entry.id === store.activeDraftId);
      const defaultRequest = urlParams.get("mode") === "default";
      const defaultDraftId = "draft_profile_default_" + (localStorage.getItem("jxa_active_profile_id") || "default");
      const existingDefault = defaultRequest && store.drafts.find(entry => entry.id === defaultDraftId);
      const saved = defaultRequest ? existingDefault?.draft || {} : storedActive?.draft || savedDraft?.draft || {};
      if (existingDefault) {
        store.activeDraftId = existingDefault.id;
        window.JobXApplyResumeStudio.saveAllDrafts(getActiveUserId(), store);
      }
      const importRequest = urlParams.get("mode") === "import";
      let importedProfile;
      if (importRequest) {
        try {
          const staged = JSON.parse(sessionStorage.getItem("jxa_import_draft") || "null");
          sessionStorage.removeItem("jxa_import_draft");
          if (staged?.email && staged.email === localStorage.getItem("jxa_user_email")) importedProfile = staged.profile;
        } catch (_) {}
      }
      draftUsesProfile = !importedProfile && saved.useProfile !== false;
      customLatexSourceState = !importedProfile && typeof saved.customLatexSource === "string" ? saved.customLatexSource : "";
      customLatexModifiedState = Boolean(customLatexSourceState);
      const initialNorm = importedProfile
        ? Engine.normalizeProfileToResume(importedProfile, {})
        : Engine.normalizeProfileToResume(draftUsesProfile ? activeUserProfile : {}, saved, { templateId: requestedTpl || saved.templateId });
      applyNormalizedToEditor(initialNorm);
      if (importedProfile || (defaultRequest && !existingDefault)) {
        const id = defaultRequest ? defaultDraftId : "draft_" + (crypto.randomUUID?.() || Date.now());
        store.drafts.push({ id, title: defaultRequest ? "Default resume" : "Imported resume", updatedAt: Date.now(), draft: collectEditorDraft() });
        store.activeDraftId = id;
        if (!window.JobXApplyResumeStudio.saveAllDrafts(getActiveUserId(), store)) setSyncBadge("error", "Import Draft Save Failed");
      }
      refreshDraftSelector();
      lastSnapshotJson = JSON.stringify(collectEditorDraft());

      const rec = initialNorm.professional.careerClassification;
      if (requestedTpl && !choseCareerOrTemplate) {
        const tplMeta = Engine.TEMPLATE_REGISTRY[requestedTpl];
        document.getElementById("intake-experience").value = tplMeta.careerVariant === "experienced" ? "experienced" : "fresher";
        if (rec) document.getElementById("intake-level-rec").textContent = `Recommended: ${rec.recommendedLevel}`;
        document.getElementById("intake-template").value = tplMeta.id;
        document.getElementById("res-template-id").value = tplMeta.id;
        updateIntakeTemplateHint();
      } else if (rec) {
        if (!choseCareerOrTemplate) intakeCareer.value = rec.recommendedLevel;
        document.getElementById("intake-level-rec").textContent = `Recommended: ${rec.recommendedLevel}`;
        onIntakeCareerChange();
      }
      updateIntakeTemplateSelection();
      document.querySelectorAll("[data-intake-start]").forEach(button => { button.disabled = false; });

      const mode = urlParams.get("mode");
      if (mode === "import" && importedProfile) {
        history.replaceState(null, "", "?mode=edit");
      }
      if (mode === "edit" || defaultRequest || importedProfile) {
        showEditorWorkspace();
      } else {
        showIntakeScreen();
      }
    });

document.addEventListener("DOMContentLoaded", function () {
  var bindId = function (id, ev, fn) { var el = document.getElementById(id); if (el) el.addEventListener(ev, fn); };
  bindId("intake-experience", "change", onIntakeCareerChange);
  bindId("intake-role", "input", onIntakeTemplateChange);
  bindId("draft-selector", "change", function () { onSwitchDraft(this.value); });
  bindId("resume-section-menu", "change", function () { jumpToResumeSection(this); });
  bindId("res-template-id", "change", onEditorTemplateChange);
  bindId("res-experience-level", "change", onEditorCareerChange);

  ["lay-manual", "lay-density", "lay-font", "lay-pagesize", "lay-align"].forEach(function (id) {
    bindId(id, "change", function () { onLayoutSettingChange(); });
  });
  ["lay-namesize", "lay-bodysize", "lay-headsize", "lay-lineheight", "lay-margin", "lay-secgap", "lay-entgap", "lay-bullet", "lay-accent", "lay-rule"].forEach(function (id) {
    bindId(id, "change", function () { onLayoutSettingChange(true); });
  });
  bindId("latex-source-editor", "input", onLatexSourceInput);
  bindId("latex-source-editor", "scroll", function () {
    var ln = document.getElementById("latex-line-numbers");
    if (ln) ln.scrollTop = this.scrollTop;
  });

  var closeMore = function () {
    var m = document.getElementById("draft-more-menu");
    if (m) m.style.display = "none";
    document.querySelector('[data-rb-act="toggleMoreMenu"]')?.setAttribute("aria-expanded", "false");
  };
  var acts = {
    topCreateNew: function () { switchResumeTopTab("create"); if (typeof createNewResumeDraft === "function") createNewResumeDraft(); },
    showEditor: showEditorWorkspace,
    generate: triggerResumeGeneration,
    saveDraft: function () { saveResumeDraft(true); },
    refreshProfile: function () { closeMore(); refreshFromProfile(); },
    reviewRecords: function () { closeMore(); reviewAvailableProfileRecords(); },
    editResume: function () {
      switchEditorMode("fields");
      const section = document.getElementById("resume-section-menu");
      section?.focus({ preventScroll: true });
      section?.closest(".studio-section-menu")?.scrollIntoView({ block: "start" });
    },
    saveMaster: function () { closeMore(); saveSelectedToMasterProfile(); },
    toggleMoreMenu: function (event) {
      const menu = document.getElementById("draft-more-menu");
      if (!menu || menu.style.display === "block") return closeMore();
      menu.style.display = "block";
      event.target.closest("button").setAttribute("aria-expanded", "true");
    },
    newDraft: function () { createNewDraft(); closeMore(); },
    dupDraft: function () { duplicateCurrentDraft(); closeMore(); },
    renDraft: function () { renameCurrentDraft(); closeMore(); },
    undo: function () { studioUndo(); closeMore(); },
    redo: function () { studioRedo(); closeMore(); },
    delDraft: function () { deleteCurrentDraft(); closeMore(); },
    addExp: addExperienceRow,
    addEdu: addEducationRow,
    addProj: addProjectRow,
    addCert: addCertificationRow,
    addCustom: addCustomSectionFromPreset,
    autoFit: applyAutoFitLayout,
    resetLayout: resetLayoutSettings,
    visLink: insertVisualLink,
    syncVis: function () { syncVisualToFields(true); },
    copyLatexWs: copyLatexFromWorkspace,
    dlLatexWs: downloadLatexFromWorkspace,
    resetLatex: resetLatexToGenerated,
    latexFind: latexFindAndReplace,
    showIntake: showIntakeScreen,
    zoomOut: function () { changeZoom(-0.05); },
    zoomIn: function () { changeZoom(0.05); },
    zoomFit: resetZoomToFit,
    exportPdf: function () { exportPDF(); },
    exportPdfTargeted: function () { exportPDF(true); },
    toggleMenu: function (e) { toggleMenuDropdown(e); },
    exportPdfLink: function (e) { e.preventDefault(); exportPDF(); },
    copyLatexLink: function (e) { e.preventDefault(); copyLatexCode(); },
    dlLatexLink: function (e) { e.preventDefault(); downloadLatexFile(); },
    exportJsonLink: function (e) { e.preventDefault(); exportJSON(); }
  };

  document.addEventListener("click", function (e) {
    if (!e.target || !e.target.closest) return;
    var el;
    if ((el = e.target.closest("[data-rb-top-tab]"))) { switchResumeTopTab(el.dataset.rbTopTab); return; }
    if ((el = e.target.closest("[data-rb-mode]"))) { switchEditorMode(el.dataset.rbMode); return; }
    if ((el = e.target.closest("[data-rb-acc]"))) { toggleAccordion(el.dataset.rbAcc); return; }
    if ((el = e.target.closest("[data-rb-reset]"))) { resetSectionToProfile(el.dataset.rbReset); return; }
    if ((el = e.target.closest("[data-rb-vis]"))) { execVisualCmd(el.dataset.rbVis); return; }
    if ((el = e.target.closest("[data-rb-jump-acc]"))) {
      var id = "acc-" + el.dataset.rbJumpAcc;
      toggleAccordion(id);
      var secEl = document.getElementById(id);
      if (secEl) secEl.scrollIntoView({ behavior: "smooth" });
      return;
    }
    if ((el = e.target.closest("[data-rb-act]"))) { var fn = acts[el.dataset.rbAct]; if (fn) fn(e); }
  });
});
