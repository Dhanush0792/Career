// Auth & Navigation
if (typeof requireAuth === 'function') requireAuth();
if (typeof renderNav === 'function') renderNav(document.getElementById('main-nav'), 'profile-setup.html');

// Welcome / Welcome Back Notification
(function checkWelcomeGreeting() {
  const urlParams = new URLSearchParams(window.location.search);
  const welcomeType = urlParams.get('welcome') || sessionStorage.getItem('jxa_welcome_type');
  if (welcomeType) {
    sessionStorage.removeItem('jxa_welcome_type');
    const email = localStorage.getItem('jxa_user_email') || '';
    const rawName = (localStorage.getItem('jxa_user_name') || email.split('@')[0] || 'User').trim();
    const cleanName = rawName ? (rawName.charAt(0).toUpperCase() + rawName.slice(1)) : 'User';

    if (welcomeType === 'pro') {
      if (typeof showToast === 'function') {
        showToast(`🚀 JobXApply Pro Active! Let's complete your master profile.`, 'success');
      }
    } else if (welcomeType === 'new') {
      if (typeof showToast === 'function') {
        showToast(`🎉 Welcome to JobXApply, ${cleanName}! Let's build your master profile.`, 'success');
      }
    } else if (welcomeType === 'back') {
      if (typeof showToast === 'function') {
        showToast(`👋 Welcome back, ${cleanName}! Your profile details are loaded.`, 'success');
      }
    }
    // Pre-fill employmentStatus from onboarding answers if not set yet
    try {
      const rawGoals = localStorage.getItem('jxa_onboarding_goals');
      if (rawGoals) {
        const goals = JSON.parse(rawGoals);
        const empEl = document.getElementById('f-employmentStatus');
        if (empEl && !empEl.value && goals.experienceLevel) {
          empEl.value = goals.experienceLevel === 'Fresher' ? 'Fresher' : 'Experienced';
          if (typeof toggleEmploymentFields === 'function') toggleEmploymentFields();
        }
      }
    } catch (e) {}
    if (urlParams.has('welcome')) {
      const cleanUrl = window.location.pathname + window.location.search.replace(/[?&]welcome=[^&]+/, '').replace(/^&/, '?');
      window.history.replaceState({}, document.title, cleanUrl || window.location.pathname);
    }
  }
})();

// Section IDs for Navigation
const SECTION_IDS = [
  'section-basics',
  'section-academic',
  'section-certifications',
  'section-skills',
  'section-experience',
  'section-vault',
  'section-screening',
  'section-security'
];

function scrollToSection(e, sectionId) {
  if (e && e.preventDefault) e.preventDefault();
  const el = document.getElementById(sectionId);
  if (el) {
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

// Collapsible Toggle Helper
function toggleCollapsible(bodyId, btn) {
  const body = document.getElementById(bodyId);
  if (!body) return;
  const isOpen = body.classList.toggle('open');
  const arrow = btn.querySelector('.collapsible-arrow');
  if (arrow) arrow.innerHTML = isOpen ? '&#9652;' : '&#9662;';
}

// ── Skills Tag Management (Naukri style) ────────────────────────────────────
let currentSkills = [];

function renderSkillChips() {
  const container = document.getElementById('skill-chips-container');
  const hiddenInput = document.getElementById('f-skills');
  if (!container) return;
  container.innerHTML = '';

  if (currentSkills.length === 0) {
    container.innerHTML = '<span style="font-family:var(--mono); font-size:11px; color:var(--dim); padding:4px 0;">No skills added yet. Add from below or type above.</span>';
    if (hiddenInput) hiddenInput.value = '';
    return;
  }

  currentSkills.forEach((skill, idx) => {
    const chip = document.createElement('span');
    chip.className = 'skill-chip';
    chip.innerHTML = `${escapeHtml(skill)} <button type="button" class="skill-chip-del" data-ps-rm-skill="${idx}" title="Remove ${escapeHtml(skill)}">&times;</button>`;
    container.appendChild(chip);
  });

  if (hiddenInput) hiddenInput.value = currentSkills.join(', ');
}

function addSkillTag(skillName) {
  if (!skillName) return;
  const clean = skillName.trim();
  if (!clean) return;
  if (!currentSkills.some(s => s.toLowerCase() === clean.toLowerCase())) {
    currentSkills.push(clean);
    renderSkillChips();
    triggerAutoSave();
  }
}

function addSkillFromInput() {
  const input = document.getElementById('new-skill-input');
  if (!input) return;
  const val = input.value.trim();
  if (val) {
    // Check if comma-separated
    val.split(',').map(s => s.trim()).filter(Boolean).forEach(s => addSkillTag(s));
    input.value = '';
  }
}

function removeSkillTag(idx) {
  currentSkills.splice(idx, 1);
  renderSkillChips();
  triggerAutoSave();
}

// ── Certifications Dynamic Management ───────────────────────────────────────
let currentCertifications = [];

function renderCertifications() {
  const list = document.getElementById('certifications-list');
  if (!list) return;
  list.innerHTML = '';

  if (currentCertifications.length === 0) {
    list.innerHTML = '<div style="font-family:var(--mono); font-size:11px; color:var(--dim); padding:10px 0;">No certifications added yet. Click "+ Add Certification" or upload resume.</div>';
    return;
  }

  currentCertifications.forEach((cert, idx) => {
    const card = document.createElement('div');
    card.className = 'cert-card';
    card.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
        <span style="font-family:var(--mono); font-size:11px; font-weight:700; color:var(--primary); text-transform:uppercase;">
          Certification #${idx + 1}
        </span>
        <button type="button" class="btn btn-danger" data-ps-rm-cert="${idx}" style="padding:3px 10px; font-size:10px;">Remove</button>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label>Certification / License Name *</label>
          <input type="text" value="${escapeHtml(cert.name || '')}" placeholder="e.g. Oracle Cloud Infrastructure (OCI) Foundations Associate" data-ps-cert-idx="${idx}" data-ps-cert-field="name">
        </div>
        <div class="form-group">
          <label>Issuing Organization</label>
          <input type="text" value="${escapeHtml(cert.issuer || '')}" placeholder="e.g. Oracle, AWS, Microsoft, Cisco" data-ps-cert-idx="${idx}" data-ps-cert-field="issuer">
        </div>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label>Issue Date</label>
          <input type="text" value="${escapeHtml(cert.issueDate || '')}" placeholder="e.g. May 2024 or 2024-05" data-ps-cert-idx="${idx}" data-ps-cert-field="issueDate">
        </div>
        <div class="form-group">
          <label>Expiry Date</label>
          <div style="display:grid; grid-template-columns: 1fr auto; gap:8px; align-items:center;">
            <input type="text" value="${escapeHtml(cert.expiryDate || '')}" placeholder="e.g. May 2027 or Never" data-ps-cert-idx="${idx}" data-ps-cert-field="expiryDate">
            <label style="display:flex; align-items:center; gap:4px; font-size:10px; cursor:pointer; text-transform:none;">
              <input type="checkbox" ${cert.noExpiry ? 'checked' : ''} data-ps-cert-idx="${idx}" data-ps-cert-field="noExpiry"> No Expiry
            </label>
          </div>
        </div>
      </div>
      <div class="form-group full">
        <label>Credential ID / Verification URL</label>
        <input type="text" value="${escapeHtml(cert.credentialId || '')}" placeholder="e.g. Verification URL or Certificate ID" data-ps-cert-idx="${idx}" data-ps-cert-field="credentialId">
      </div>
    `;
    list.appendChild(card);
  });
}

function addCertificationCard(initData = {}) {
  currentCertifications.push({
    id: 'cert_' + Date.now() + Math.random().toString(36).substr(2, 4),
    name: initData.name || '',
    issuer: initData.issuer || guessCertificateIssuer(initData.name || ''),
    issueDate: initData.issueDate || '',
    expiryDate: initData.expiryDate || '',
    noExpiry: initData.noExpiry !== undefined ? initData.noExpiry : true,
    credentialId: initData.credentialId || ''
  });
  renderCertifications();
  triggerAutoSave();
}

function updateCertField(idx, field, val) {
  if (currentCertifications[idx]) {
    currentCertifications[idx][field] = val;
    triggerAutoSave();
  }
}

function removeCertificationCard(idx) {
  currentCertifications.splice(idx, 1);
  renderCertifications();
  triggerAutoSave();
}

function guessCertificateIssuer(certName) {
  if (!certName) return '';
  const low = certName.toLowerCase();
  if (low.includes('oracle') || low.includes('oci')) return 'Oracle';
  if (low.includes('aws') || low.includes('amazon')) return 'Amazon Web Services (AWS)';
  if (low.includes('azure') || low.includes('microsoft')) return 'Microsoft';
  if (low.includes('google') || low.includes('gcp')) return 'Google Cloud';
  if (low.includes('cisco') || low.includes('ccna')) return 'Cisco';
  if (low.includes('kubernetes') || low.includes('ckad') || low.includes('cka')) return 'Linux Foundation / CNCF';
  if (low.includes('meta')) return 'Meta';
  return '';
}

// ── In-Section Document Uploads Handling ─────────────────────────────────────
let uploadedDocs = {};

function handleDocUpload(file, docKey, statusElId) {
  if (!file) return;
  if (docKey === "profilePhoto_doc" && (!["image/jpeg", "image/png"].includes(file.type) || !file.size || file.size > 1572864)) {
    showToast("Choose a JPEG or PNG photo up to 1.5 MB.", "error");
    return;
  }
  const uploadPersona = currentPersonaId;
  const statusEl = document.getElementById(statusElId);
  if (docKey === 'diploma_doc' && (!/\.(pdf|png|jpe?g)$/i.test(file.name) || !file.size || file.size > 10 * 1024 * 1024)) {
    showToast('Choose a nonempty PDF, PNG or JPEG of 10 MB or less.', 'error');
    return;
  }
  if (docKey === 'masterResume_doc' && (!/\.(pdf|docx)$/i.test(file.name) || !file.size || file.size > 10 * 1024 * 1024)) {
    showToast('Choose a nonempty PDF or DOCX of 10 MB or less.', 'error');
    return;
  }
  const reader = new FileReader();
  reader.onload = async (e) => {
    if (currentPersonaId !== uploadPersona) return;
    const binaryData = e.target.result;
    const meta = {
      name: file.name,
      size: (file.size / 1024).toFixed(1) + ' KB',
      bytes: file.size,
      type: file.type,
      storage: 'indexeddb',
      updatedAt: Date.now()
    };
    if (docKey === "profilePhoto_doc") meta.localFileId = crypto.randomUUID();
    // Keep binary data inline for files <= 1.5MB so extension autofill can attach them directly
    if (docKey !== 'profilePhoto_doc' && file.size <= 1572864 && typeof binaryData === 'string') {
      meta.data = binaryData;
    }
    uploadedDocs[docKey] = meta;

    // Decouple full binary into IndexedDB
    if (window.CareerBridgeDocsDB && window.CareerBridgeDocsDB.saveDocBinary) {
      try {
        await window.CareerBridgeDocsDB.saveDocBinary(meta.localFileId || docKey, {
          ...meta,
          docKey: docKey,
          data: binaryData
        });
      } catch (idbErr) {
        console.warn("Could not save document binary to IndexedDB:", idbErr);
      }
    }

    if (currentPersonaId !== uploadPersona) return;
    if (statusEl) {
      statusEl.innerHTML = `<span style="color:var(--success); font-weight:700;">&#10003; ${escapeHtml(file.name)}</span> <span style="color:var(--dim); font-size:10px;">(${(file.size / 1024).toFixed(1)} KB)</span>`;
    }
    if (docKey === 'profilePhoto_doc') refreshProfilePhoto();
    triggerAutoSave();
    updateProfileCompleteness();
    showToast(`Uploaded ${file.name}`, 'success');
  };
  reader.readAsDataURL(file);
}

function removeDoc(docKey, statusElId, inputElId) {
  const localFileId = uploadedDocs[docKey]?.localFileId;
  delete uploadedDocs[docKey];
  if (window.CareerBridgeDocsDB && window.CareerBridgeDocsDB.deleteDocBinary) {
    window.CareerBridgeDocsDB.deleteDocBinary(localFileId || docKey).catch(() => {});
  }
  const statusEl = document.getElementById(statusElId);
  const inputEl = document.getElementById(inputElId);
  if (statusEl) statusEl.textContent = 'No document uploaded yet';
  if (docKey === 'profilePhoto_doc') refreshProfilePhoto();
  if (inputEl) inputEl.value = '';
  triggerAutoSave();
  updateProfileCompleteness();
}

async function refreshProfilePhoto() {
  const image = document.getElementById("profile-photo-preview");
  image.hidden = true;
  image.removeAttribute("src");
  const ref = uploadedDocs.profilePhoto_doc?.localFileId;
  if (!ref || !window.CareerBridgeDocsDB) return;
  try {
    const file = await window.CareerBridgeDocsDB.getDocBinary(ref);
    if (uploadedDocs.profilePhoto_doc?.localFileId === ref &&
        /^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/=]+$/i.test(file?.data || "")) {
      image.src = file.data;
      image.hidden = false;
    }
  } catch (_) {}
}

function updateDocDisplay(docKey, statusElId) {
  const statusEl = document.getElementById(statusElId);
  if (!statusEl) return;
  if (docKey === 'profilePhoto_doc') refreshProfilePhoto();
  const doc = uploadedDocs[docKey];
  if (doc && doc.name) {
    statusEl.innerHTML = `<span style="color:var(--success); font-weight:700;">&#10003; ${escapeHtml(doc.name)}</span> <span style="color:var(--dim); font-size:10px;">(${doc.size || ''})</span>`;
  } else {
    statusEl.textContent = 'No document uploaded yet';
  }
}

// ── Custom Snippets Management ──────────────────────────────────────────────
let currentCustomSnippets = [];

function renderCustomSnippets() {
  const container = document.getElementById("custom-snippets-container");
  if (!container) return;
  container.innerHTML = "";

  if (currentCustomSnippets.length === 0) {
    container.innerHTML = '<div style="font-family:var(--mono); font-size:11px; color:var(--dim); padding:6px 0;">No custom snippets added yet. Click "+ Add Snippet" to add one.</div>';
    return;
  }

  currentCustomSnippets.forEach((snip, idx) => {
    const card = document.createElement("div");
    card.style.background = "rgba(0,0,0,0.25)";
    card.style.border = "1px solid var(--glass-border)";
    card.style.borderRadius = "8px";
    card.style.padding = "12px";
    card.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
        <input type="text" value="${escapeHtml(snip.title || '')}" placeholder="Snippet Title (e.g. Relocation Willingness)" data-ps-snip-idx="${idx}" data-ps-snip-field="title" style="background:transparent; border:none; border-bottom:1px solid #E3E8EE; color:var(--primary); font-family:var(--mono); font-size:11px; font-weight:700; width:65%; outline:none;">
        <button type="button" class="btn btn-danger" data-ps-rm-snip="${idx}" style="padding:2px 8px; font-size:10px;">Remove</button>
      </div>
      <input type="text" value="${escapeHtml(snip.aliases || '')}" placeholder="Match Keywords (comma-separated, e.g. relocate, willing to relocate)" data-ps-snip-idx="${idx}" data-ps-snip-field="aliases" style="background:#FFFFFF; border:1px solid var(--glass-border); border-radius:4px; color:var(--muted); font-family:var(--mono); font-size:10px; width:100%; padding:6px 8px; margin-bottom:8px; outline:none;">
      <textarea placeholder="Your pre-written answer..." data-ps-snip-idx="${idx}" data-ps-snip-field="body" style="min-height:70px; background:#FFFFFF; border:1px solid var(--glass-border); border-radius:4px; color:var(--text); font-family:var(--body); font-size:11px; width:100%; padding:8px; outline:none;">${escapeHtml(snip.body || '')}</textarea>
    `;
    container.appendChild(card);
  });
}

async function importApprovedApplicationAnswers() {
  const status = document.getElementById("approved-answer-import-status");
  const profileId = currentPersonaId;
  const email = localStorage.getItem("jxa_user_email") || "";
  if (!email || typeof sendToJobXApplyExtension !== "function") {
    status.textContent = "Connect the extension with this JobXApply account.";
    return;
  }
  const response = await new Promise(resolve => sendToJobXApplyExtension("jobxapply:readApprovedAnswers", { email, profileId }, resolve));
  if (profileId !== currentPersonaId || email !== (localStorage.getItem("jxa_user_email") || "")) return;
  if (!response?.ok) {
    status.textContent = "Connect and sync the updated extension with this Career Profile.";
    return;
  }
  const known = new Set(currentCustomSnippets.map(item => item.title?.trim().toLowerCase()));
  let count = 0;
  for (const item of Array.isArray(response.entries) ? response.entries : []) {
    const title = String(item.title || "").trim().slice(0, 150);
    const body = String(item.body || "").trim().slice(0, 120);
    if (!title || !body || known.has(title.toLowerCase())) continue;
    known.add(title.toLowerCase());
    currentCustomSnippets.push({ id: item.id, title, aliases: String(item.aliases || "").slice(0, 150), body });
    count++;
  }
  renderCustomSnippets();
  if (count) triggerAutoSave();
  status.textContent = count ? `${count} approved answers imported. Use Save & Sync to sync them.` : "No new approved answers to import.";
}

function addCustomSnippet() {
  currentCustomSnippets.push({
    id: "snip_" + Date.now(),
    title: "",
    aliases: "",
    body: ""
  });
  renderCustomSnippets();
  triggerAutoSave();
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

// ── Persona & Fields State Engine ───────────────────────────────────────────
const FIELDS = [
  'fullName', 'legalName', 'firstName', 'lastName', 'email', 'phoneCode', 'phone', 'dob', 'city', 'state', 'country',
  'alternativeEmail', 'pincode', 'maritalStatus', 'preferredLocations', 'preferredWorkMode',
  'employmentStatus', 'currentCompany', 'currentSalary', 'expectedSalary', 'noticePeriod',
  'servingNoticePeriod', 'lastWorkingDay', 'shiftPreference',
  'totalExperience', 'headline', 'skills', 'summary', 'linkedin', 'github', 'portfolio', 'twitter', 'leetcode', 'otherProfileUrl',
  'experience', 'resumeDraft', 'coverLetterDraft', 'otherDocuments', 'handicapped', 'healthIssues',
  'q_application_source', 'q_interview_availability', 'q_work_schedule', 'q_travel_availability',
  'q_why_hire', 'q_why_company', 'q_achievement', 'q_challenge',
  'edu10_school', 'edu10_board', 'edu10_year', 'edu10_cgpa',
  'edu12_school', 'edu12_board', 'edu12_year', 'edu12_cgpa',
  'eduGrad_college', 'eduGrad_degree', 'eduGrad_stream', 'eduGrad_year', 'eduGrad_cgpa',
  'eduPG_college', 'eduPG_degree', 'eduPG_stream', 'eduPG_year', 'eduPG_cgpa',
  'eduMasters_college', 'eduMasters_degree', 'eduMasters_stream', 'eduMasters_year', 'eduMasters_cgpa',
  'eduPhD_college', 'eduPhD_degree', 'eduPhD_stream', 'eduPhD_year', 'eduPhD_cgpa',
  'workAuthStatus', 'requireSponsorship', 'visaType', 'noticePeriodDays', 'willingToRelocate', 'willingToTravel',
  'earliestStartDate', 'currentFixedSalary', 'currentSalaryCurrency', 'expectedFixedSalary', 'expectedSalaryCurrency',
  'salaryNegotiable', 'genderIdentity', 'veteranStatus', 'disabilityStatus', 'raceEthnicity', 'legallyAuthorized',
  'previouslyEmployedHere', 'hasRelativesHere', 'securityClearance'
];

let allPersonas = { "default": { profileName: "Primary Profile" } };
let currentPersonaId = "default";

function updatePersonaDropdown() {
  const sel = document.getElementById("persona-selector");
  if (!sel) return;
  sel.innerHTML = "";
  Object.keys(allPersonas).forEach(id => {
    const p = allPersonas[id] || {};
    const opt = document.createElement("option");
    opt.value = id;
    opt.textContent = p.profileName || p.targetRole || p.fullName || ("Persona " + id);
    if (id === currentPersonaId) opt.selected = true;
    sel.appendChild(opt);
  });
}

let careerRecordsEdited = false;
const careerEditors = new Map();

function collectCareerRows(key) {
  const fields = JXA_CareerRecords.definitions[key].fields;
  const list = careerEditors.get(key);
  return Array.from(list?.children || [], card => {
    const record = { id: card.dataset.recordId };
    if (card.dataset.selected === "false") record.selected = false;
    for (const [field, , , , kind] of fields) {
      const input = card.querySelector(`[data-record-field="${field}"]`);
      const value = input.value.trim();
      record[field] = kind === "boolean" ? input.checked :
        kind === "lines" || kind === "list" ? value.split(kind === "lines" ? /\r?\n/ : /[,;\n]/).map(item => item.trim()).filter(Boolean) : value;
    }
    return record;
  }).filter(record => fields.some(([field, , , , kind]) => kind !== "boolean" && Boolean(record[field]?.length)));
}

function populateCareerRows(profile) {
  const editor = document.getElementById("career-record-editor");
  editor.replaceChildren();
  document.getElementById("career-project-editor").replaceChildren();
  careerEditors.clear();
  careerRecordsEdited = false;
  for (const [key, definition] of Object.entries(JXA_CareerRecords.definitions)) {
    const group = document.createElement("section");
    const heading = document.createElement("h3");
    heading.textContent = definition.title;
    const list = document.createElement("div");
    careerEditors.set(key, list);
    const empty = document.createElement("p");
    empty.textContent = key === "experienceList" ? "Add a job, internship, freelance engagement, or training role if applicable." : "Add academic, independent, or professional projects you can describe.";
    const add = document.createElement("button");
    add.type = "button";
    add.className = "btn btn-outline";
    add.textContent = `Add ${definition.singular}`;
    const note = document.createElement("p");
    note.setAttribute("role", "status");
    const tenure = document.createElement("p");
    function updateTenure() {
      if (key !== "experienceList") return;
      const result = JXA_CareerRecords.experienceSummary(collectCareerRows(key));
      const breakdown = Object.entries(result.byType).map(([type, count]) => `${type}: ${count} months`).join(" · ");
      tenure.textContent = `Dated records cover ${result.months} non-overlapping months.${breakdown ? " " + breakdown + "." : ""}${result.undated ? ` ${result.undated} records need clearer dates.` : ""}`;
    }
    function syncEmpty() {
      empty.hidden = list.childElementCount > 0;
      add.disabled = list.childElementCount >= JXA_CareerRecords.MAX_RECORDS;
      updateTenure();
    }
    function show(record) {
      const card = document.createElement("fieldset");
      card.className = "career-record-card";
      card.dataset.recordId = record.id;
      if (record.selected === false) card.dataset.selected = "false";
      const legend = document.createElement("legend");
      legend.textContent = record.role || record.organization || record.name || `New ${definition.singular}`;
      card.append(legend);
      for (const [key, title, max, , kind] of definition.fields) {
        const label = document.createElement("label");
        label.append(document.createTextNode(title));
        const input = document.createElement(kind === "lines" ? "textarea" : "input");
        input.dataset.recordField = key;
        if (kind === "boolean") {
          input.type = "checkbox";
          input.checked = Boolean(record[key]);
          label.classList.add("career-record-checkbox");
        } else {
          if (kind === "url") input.type = "url";
          if (kind === "lines") input.rows = 3;
          input.maxLength = max;
          input.value = Array.isArray(record[key]) ? record[key].join(kind === "lines" ? "\n" : ", ") : record[key] || "";
        }
        input.addEventListener("input", () => { careerRecordsEdited = true; updateTenure(); });
        input.addEventListener("change", () => { careerRecordsEdited = true; updateTenure(); });
        label.append(input);
        if (kind === "lines") label.className = "career-record-wide";
        card.append(label);
      }
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "career-record-remove";
      remove.textContent = `Remove ${definition.singular}`;
      remove.addEventListener("click", () => {
        if (!window.confirm(`Remove this ${definition.singular} from Career Profile?`)) return;
        careerRecordsEdited = true;
        card.remove();
        syncEmpty();
        add.focus();
        triggerAutoSave();
      });
      card.append(remove);
      list.append(card);
      syncEmpty();
      return card;
    }
    for (const record of JXA_CareerRecords.read(profile, key)) show(record);
    add.addEventListener("click", () => {
      if (add.disabled) return;
      show({ id: "record_" + crypto.randomUUID() }).querySelector("input")?.focus();
      note.textContent = "Enter the details you know. This record will be checked when you save.";
    });
    group.append(heading, empty, list, add, note);
    if (key === "experienceList") group.append(tenure);
    (key === "experienceList" ? editor : document.getElementById("career-project-editor")).append(group);
    syncEmpty();
  }
  const notes = ["experience", "projects"].map(key => JXA_CareerRecords.legacyNotes(profile, key)).filter(Boolean).join("\n\n");
  document.getElementById("f-experience").value = notes;
  document.getElementById("career-legacy").hidden = !notes.trim();
}

function extractCurrentFormProfile() {
  const existing = allPersonas[currentPersonaId] || {};
  const profile = { ...existing };
  delete profile.encryptedBlob;
  FIELDS.forEach(f => {
    const el = document.getElementById('f-' + f);
    if (el && f !== 'experience') profile[f] = el.value.trim();
  });
  profile.eduGrad_pursuing = document.getElementById('f-eduGrad_pursuing')?.checked || false;
  profile.eduPG_pursuing = document.getElementById('f-eduPG_pursuing')?.checked || false;
  profile.eduMasters_pursuing = document.getElementById('f-eduPG_pursuing')?.checked || false;
  profile.eduPhD_pursuing = document.getElementById('f-eduPhD_pursuing')?.checked || false;

  profile.customSnippets = currentCustomSnippets;
  profile.certifications = currentCertifications;
  profile.certificationsList = currentCertifications;
  profile.skillsList = currentSkills;
  profile.uploadedDocs = uploadedDocs;

  // Preserve structured arrays from existing persona so profile saves never silently drop projects/experienceList
  const existingPersona = (allPersonas && allPersonas[currentPersonaId]) || {};
  if (Array.isArray(existingPersona.skillGroups)) {
    const current = new Set(currentSkills);
    const groups = existingPersona.skillGroups.map(group => ({
      ...group, items: (Array.isArray(group.items) ? group.items : []).filter(item => current.has(item))
    })).filter(group => group.items.length);
    const grouped = new Set(groups.flatMap(group => group.items));
    const ungrouped = currentSkills.filter(skill => !grouped.has(skill));
    if (ungrouped.length) groups.push({ category: "Skills", items: ungrouped });
    profile.skillGroups = groups;
  }
  ['education', 'educationEntries', 'projects', 'projectsList', 'experienceList', 'customSections', 'additionalInformation', 'achievements', 'languages'].forEach(k => {
    if (existingPersona[k] !== undefined && profile[k] === undefined) {
      profile[k] = existingPersona[k];
    }
  });

  if (careerRecordsEdited || existingPersona.careerRecordsVersion === 1) {
    profile.careerRecordsVersion = 1;
    for (const key of Object.keys(JXA_CareerRecords.definitions)) profile[key] = collectCareerRows(key);
  }

  // Synchronize target roles
  const activeRoles = [];
  document.querySelectorAll(".role-chip-cb:checked").forEach(cb => {
    activeRoles.push(cb.value);
  });
  const customRoles = document.getElementById("target-roles-custom").value.split(",").map(role => role.trim()).filter(Boolean);
  const rolesByName = new Map();
  for (const role of [...activeRoles, ...customRoles]) if (!rolesByName.has(role.toLowerCase())) rolesByName.set(role.toLowerCase(), role);
  profile.targetRoles = [...rolesByName.values()].join(", ");

  // Synchronize preferred work locations (chips + Other custom cities)
  const activeLocs = [];
  document.querySelectorAll(".loc-chip-cb:checked").forEach(cb => {
    if (!activeLocs.includes(cb.value)) activeLocs.push(cb.value);
  });
  const otherLocChecked = document.getElementById("loc-chip-other")?.checked;
  const customLocRaw = document.getElementById("f-preferredLocationsCustom")?.value || "";
  if (otherLocChecked || customLocRaw.trim()) {
    customLocRaw.split(",").map(s => s.trim()).filter(Boolean).forEach(c => {
      if (!activeLocs.some(x => x.toLowerCase() === c.toLowerCase())) activeLocs.push(c);
    });
  }
  profile.preferredLocations = activeLocs.join(", ");
  const hiddenLocEl = document.getElementById("f-preferredLocations");
  if (hiddenLocEl) hiddenLocEl.value = profile.preferredLocations;

  // Bidirectional salary & notice period compatibility
  if (!profile.expectedSalary && profile.expectedFixedSalary) profile.expectedSalary = profile.expectedFixedSalary;
  if (!profile.expectedFixedSalary && profile.expectedSalary) profile.expectedFixedSalary = profile.expectedSalary;
  if (!profile.currentSalary && profile.currentFixedSalary) profile.currentSalary = profile.currentFixedSalary;
  if (!profile.currentFixedSalary && profile.currentSalary) profile.currentFixedSalary = profile.currentSalary;

  profile.profileName = allPersonas[currentPersonaId]?.profileName || profile.targetRole || "Primary Profile";
  return profile;
}

function toggleOtherLocationInput(show, shouldFocus = true) {
  const wrap = document.getElementById("preferred-locations-custom-wrap");
  const input = document.getElementById("f-preferredLocationsCustom");
  if (wrap) wrap.style.display = show ? "flex" : "none";
  if (!show && input) {
    input.value = "";
    if (typeof triggerAutoSave === "function") triggerAutoSave();
  } else if (show && shouldFocus && input) {
    input.focus();
  }
}

function syncSalaryPair(kind, source) {
  const simpleId = kind === 'current' ? 'f-currentSalary' : 'f-expectedSalary';
  const fixedId = kind === 'current' ? 'f-currentFixedSalary' : 'f-expectedFixedSalary';
  const simpleEl = document.getElementById(simpleId);
  const fixedEl = document.getElementById(fixedId);
  if (!simpleEl || !fixedEl) return;
  if (source === 'simple') fixedEl.value = simpleEl.value;
  else simpleEl.value = fixedEl.value;
}

function syncNoticePair(source) {
  const selEl = document.getElementById('f-noticePeriod');
  const txtEl = document.getElementById('f-noticePeriodDays');
  if (!selEl || !txtEl) return;
  if (source === 'select') {
    const days = Number(selEl.value || 0);
    txtEl.value = days === 0 ? 'Immediate' : `${days} days`;
  } else {
    const m = String(txtEl.value || '').match(/\d+/);
    if (m && ['0', '15', '30', '60', '90'].includes(m[0])) {
      selEl.value = m[0];
    }
  }
}

function populateFormFields(p) {
  if (!p) return;
  populateCareerRows(p);
  FIELDS.forEach(f => {
    const el = document.getElementById('f-' + f);
    if (!el) return;
    if (f === 'experience') return;
    el.value = p[f] ?? '';
  });

  // Checkboxes
  if (document.getElementById('f-eduGrad_pursuing')) document.getElementById('f-eduGrad_pursuing').checked = Boolean(p.eduGrad_pursuing);
  if (document.getElementById('f-eduPG_pursuing')) document.getElementById('f-eduPG_pursuing').checked = Boolean(p.eduPG_pursuing);
  if (document.getElementById('f-eduPhD_pursuing')) document.getElementById('f-eduPhD_pursuing').checked = Boolean(p.eduPhD_pursuing);

  // If PG has data, automatically open collapsible
  if (p.eduPG_college || p.eduPG_degree || p.eduMasters_college) {
    const pgBody = document.getElementById('pg-body');
    if (pgBody) pgBody.classList.add('open');
  }
  // If PhD has data, open collapsible
  if (p.eduPhD_college || p.eduPhD_degree) {
    const phdBody = document.getElementById('phd-body');
    if (phdBody) phdBody.classList.add('open');
  }

  // Skills
  if (Array.isArray(p.skillsList) && p.skillsList.length > 0) {
    currentSkills = [...p.skillsList];
  } else if (p.skills) {
    currentSkills = Array.isArray(p.skills) ? p.skills.map(s => String(s).trim()).filter(Boolean) : String(p.skills || '').split(',').map(s => s.trim()).filter(Boolean);
  } else {
    currentSkills = [];
  }
  renderSkillChips();

  // Certifications
  if (Array.isArray(p.certifications) || Array.isArray(p.certificationsList)) {
    currentCertifications = [...(Array.isArray(p.certifications) ? p.certifications : p.certificationsList)];
  } else {
    currentCertifications = [];
  }
  renderCertifications();

  // Uploaded Docs
  {
    uploadedDocs = p.uploadedDocs && typeof p.uploadedDocs === 'object' ? { ...p.uploadedDocs } : {};
    document.getElementById('file-profilePhoto').value = '';
    updateDocDisplay('edu10_doc', 'doc-status-edu10');
    updateDocDisplay('edu12_doc', 'doc-status-edu12');
    updateDocDisplay('diploma_doc', 'doc-status-diploma');
    updateDocDisplay('eduGrad_doc', 'doc-status-eduGrad');
    updateDocDisplay('eduPG_doc', 'doc-status-eduPG');
    updateDocDisplay('eduPhD_doc', 'doc-status-eduPhD');
    updateDocDisplay('masterResume_doc', 'doc-status-masterResume');
    updateDocDisplay('profilePhoto_doc', 'doc-status-profilePhoto');
    updateDocDisplay('collegeId_doc', 'doc-status-collegeId');
    updateDocDisplay('govtId_doc', 'doc-status-govtId');
  }

  // Custom Snippets
  currentCustomSnippets = Array.isArray(p.customSnippets) ? p.customSnippets : [];
  renderCustomSnippets();

  // Target Roles checkboxes
  const activeRoles = String(p.targetRoles || "").split(",").map(role => role.trim()).filter(Boolean);
  const activeRoleNames = new Set(activeRoles.map(role => role.toLowerCase()));
  const rolePresets = new Set();
  document.querySelectorAll(".role-chip-cb").forEach(cb => {
    const name = cb.value.toLowerCase();
    cb.checked = activeRoleNames.has(name);
    rolePresets.add(name);
  });
  document.getElementById("target-roles-custom").value = activeRoles.filter(role => !rolePresets.has(role.toLowerCase())).join(", ");

  // Preferred Locations checkboxes + Other custom field
  const rawLocs = Array.isArray(p.preferredLocations)
    ? p.preferredLocations
    : String(p.preferredLocations || "").split(",").map(s => s.trim()).filter(Boolean);
  const chipValues = new Set();
  document.querySelectorAll(".loc-chip-cb").forEach(cb => {
    chipValues.add(cb.value.toLowerCase());
    cb.checked = rawLocs.some(loc => loc.toLowerCase() === cb.value.toLowerCase());
  });
  const customLocs = rawLocs.filter(loc => !chipValues.has(loc.toLowerCase()));
  const customLocEl = document.getElementById("f-preferredLocationsCustom");
  const otherCbEl = document.getElementById("loc-chip-other");
  if (customLocEl) customLocEl.value = customLocs.join(", ");
  if (otherCbEl) {
    otherCbEl.checked = customLocs.length > 0;
    toggleOtherLocationInput(customLocs.length > 0, false);
  }

  // Populate cross-synced salary & notice fields if only one side was stored
  const expSimple = document.getElementById("f-expectedSalary");
  const expFixed = document.getElementById("f-expectedFixedSalary");
  if (expSimple && expFixed) {
    if (!expSimple.value && expFixed.value) expSimple.value = expFixed.value;
    if (!expFixed.value && expSimple.value) expFixed.value = expSimple.value;
  }
  const curSimple = document.getElementById("f-currentSalary");
  const curFixed = document.getElementById("f-currentFixedSalary");
  if (curSimple && curFixed) {
    if (!curSimple.value && curFixed.value && curFixed.value !== "0") curSimple.value = curFixed.value;
    if ((!curFixed.value || curFixed.value === "0") && curSimple.value) curFixed.value = curSimple.value;
  }

  toggleEmploymentFields();
}

function toggleEmploymentFields() {
  const statusEl = document.getElementById("f-employmentStatus");
  if (!statusEl) return;
  const status = statusEl.value;
  const grpNotice = document.getElementById("group-noticePeriod");
  const grpExp = document.getElementById("group-totalExperience");
  if (status === "Experienced") {
    if (grpNotice) grpNotice.style.display = "flex";
    if (grpExp) grpExp.style.display = "flex";
  } else {
    if (grpNotice) grpNotice.style.display = "none";
    if (grpExp) grpExp.style.display = "none";
    // Keep saved values when the controls are hidden. A career-stage change does not confirm them.
  }
}

// ── Auto-Save Engine (Instant Local + Background Cloud Sync) ─────────────────
let autoSaveTimer = null;
let cloudAutoSyncTimer = null;
let backgroundSyncInFlight = false;

async function syncPendingProfileInBackground() {
  if (backgroundSyncInFlight || typeof saveProfile !== 'function') return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    if (typeof window.setTopbarSyncState === 'function') window.setTopbarSyncState('offline', 'Offline');
    return;
  }
  const current = extractCurrentFormProfile();
  if (!current.fullName || !current.email) return;
  if (typeof JXA_CareerRecords !== 'undefined' && JXA_CareerRecords.validate(current).length) return;

  const saveDot = document.getElementById('bottom-save-dot');
  const saveText = document.getElementById('bottom-save-status');
  backgroundSyncInFlight = true;
  if (saveDot) saveDot.style.background = '#635BFF';
  if (saveText) saveText.textContent = 'Syncing changes to Supabase cloud...';
  if (typeof window.setTopbarSyncState === 'function') window.setTopbarSyncState('syncing', 'Syncing...');

  try {
    const res = await saveProfile(current);
    if (res.syncedToCloud) {
      if (saveDot) saveDot.style.background = 'var(--success)';
      if (saveText) saveText.textContent = '✓ All changes synced to Supabase cloud';
    } else if (res.status === 409) {
      if (saveDot) saveDot.style.background = '#AD252D';
      if (saveText) saveText.textContent = 'Sync conflict. Your edits remain saved on this device.';
      const conflictBtn = document.getElementById('profile-conflict-review');
      if (conflictBtn) conflictBtn.hidden = false;
    } else if (res.offline) {
      if (saveDot) saveDot.style.background = '#F5A623';
      if (saveText) saveText.textContent = 'Saved locally (offline — will auto-sync when online)';
    } else {
      if (saveDot) saveDot.style.background = '#F5A623';
      if (saveText) saveText.textContent = 'Saved locally (cloud sync pending)';
    }
  } finally {
    backgroundSyncInFlight = false;
  }
}

function triggerAutoSave() {
  const saveDot = document.getElementById('bottom-save-dot');
  const saveText = document.getElementById('bottom-save-status');

  if (saveDot) saveDot.style.background = '#F5A623';
  if (saveText) saveText.textContent = 'Saving changes locally...';

  clearTimeout(autoSaveTimer);
  clearTimeout(cloudAutoSyncTimer);
  cloudAutoSyncTimer = null;
  autoSaveTimer = setTimeout(() => {
    autoSaveTimer = null;
    try {
      const current = extractCurrentFormProfile();
      allPersonas[currentPersonaId] = current;
      localStorage.setItem('jxa_local_profile', JSON.stringify(current));
      localStorage.setItem('jxa_local_profiles', JSON.stringify(allPersonas));
      localStorage.setItem('jxa_active_profile_id', currentPersonaId);
      localStorage.setItem('jxa_profile_cache', JSON.stringify({
        profile: current,
        profiles: allPersonas,
        activeProfileId: currentPersonaId,
        cachedAt: Date.now()
      }));
      let previous = {};
      try { previous = JSON.parse(localStorage.getItem('jxa_local_state') || '{}'); } catch (_) {}
      localStorage.setItem('jxa_local_state', JSON.stringify({
        profile: current, profiles: allPersonas, activeProfileId: currentPersonaId,
        version: previous.version || 0, origin: 'local', pending: true
      }));

      const canAutoCloud = Boolean(current.fullName && current.email &&
        !(typeof JXA_CareerRecords !== 'undefined' && JXA_CareerRecords.validate(current).length));
      if (saveDot) saveDot.style.background = '#F5A623';
      if (saveText) saveText.textContent = canAutoCloud ? 'Saved locally (pending cloud sync)' : 'All changes saved locally';
      if (typeof window.setTopbarSyncState === 'function') {
        window.setTopbarSyncState(typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'syncing',
          typeof navigator !== 'undefined' && !navigator.onLine ? 'Offline' : 'Sync pending');
      }
      updateProfileCompleteness();
      if (canAutoCloud) {
        cloudAutoSyncTimer = setTimeout(() => {
          cloudAutoSyncTimer = null;
          syncPendingProfileInBackground().catch(() => {});
        }, 1400);
      }
    } catch (err) {
      console.warn("Auto-save error:", err);
    }
  }, 400);
}

// ── Persona Switching & Management ──────────────────────────────────────────
function switchActivePersona(newId) {
  if (!allPersonas[newId]) return;
  allPersonas[currentPersonaId] = extractCurrentFormProfile();
  currentPersonaId = newId;
  localStorage.setItem('jxa_active_profile_id', newId);
  populateFormFields(allPersonas[newId]);
  updatePersonaDropdown();
  showToast(`Switched to ${allPersonas[newId].profileName || newId}`);
}

function createPersona() {
  const name = prompt("Enter title for new role persona (e.g. Java Backend Developer):");
  if (!name || !name.trim()) return;
  allPersonas[currentPersonaId] = extractCurrentFormProfile();
  const newId = "persona_" + Date.now();
  const newProfile = { ...allPersonas[currentPersonaId], profileName: name.trim(), targetRole: name.trim() };
  allPersonas[newId] = newProfile;
  currentPersonaId = newId;
  localStorage.setItem('jxa_active_profile_id', newId);
  populateFormFields(newProfile);
  updatePersonaDropdown();
  showToast(`Created persona: ${name.trim()}`);
}

function duplicatePersona() {
  const current = extractCurrentFormProfile();
  const name = prompt("Enter name for duplicated persona:", (current.profileName || "Profile") + " Copy");
  if (!name || !name.trim()) return;
  const newId = "persona_" + Date.now();
  allPersonas[newId] = { ...current, profileName: name.trim() };
  currentPersonaId = newId;
  localStorage.setItem('jxa_active_profile_id', newId);
  populateFormFields(allPersonas[newId]);
  updatePersonaDropdown();
  showToast(`Duplicated persona: ${name.trim()}`);
}

function renamePersona() {
  const currentName = allPersonas[currentPersonaId]?.profileName || "Primary Profile";
  const name = prompt("Rename current persona:", currentName);
  if (!name || !name.trim()) return;
  if (!allPersonas[currentPersonaId]) allPersonas[currentPersonaId] = {};
  allPersonas[currentPersonaId].profileName = name.trim();
  updatePersonaDropdown();
  showToast(`Renamed to: ${name.trim()}`);
}

function deletePersona() {
  const keys = Object.keys(allPersonas);
  if (keys.length <= 1) {
    if (typeof showToast === 'function') showToast("At least one persona profile must remain.", "error");
    return;
  }
  if (!confirm(`Delete persona "${allPersonas[currentPersonaId]?.profileName || currentPersonaId}"?`)) return;
  delete allPersonas[currentPersonaId];
  currentPersonaId = Object.keys(allPersonas)[0];
  localStorage.setItem('jxa_active_profile_id', currentPersonaId);
  populateFormFields(allPersonas[currentPersonaId]);
  updatePersonaDropdown();
  showToast("Persona deleted");
}

// ── Save & Cloud Sync Execution ─────────────────────────────────────────────
async function saveCloudProfile() {
  const currentProfile = extractCurrentFormProfile();
  const recordErrors = JXA_CareerRecords.validate(currentProfile);
  if (recordErrors.length) {
    document.getElementById("career-record-status").textContent = recordErrors[0];
    document.getElementById("career-record-status").focus();
    return;
  }
  document.getElementById("career-record-status").textContent = "";
  if (!currentProfile.fullName || !currentProfile.email) {
    showToast('Full Name and Email are required.', 'error');
    navigateProfileSection('personal');
    document.getElementById(currentProfile.fullName ? 'f-email' : 'f-fullName')?.focus();
    return;
  }

  const passcodeInput = document.getElementById('f-passcode');
  if (passcodeInput && passcodeInput.value.trim()) {
    localStorage.setItem('jxa_passcode', passcodeInput.value.trim());
  }

  allPersonas[currentPersonaId] = currentProfile;

  const saveDot = document.getElementById('bottom-save-dot');
  const saveText = document.getElementById('bottom-save-status');

  if (saveDot) saveDot.style.background = '#635BFF';
  if (saveText) saveText.textContent = 'Saving & syncing with Supabase cloud...';

  clearTimeout(autoSaveTimer);
  autoSaveTimer = null;
  clearTimeout(cloudAutoSyncTimer);
  cloudAutoSyncTimer = null;
  const res = await saveProfile(currentProfile);

  if (res.syncedToCloud) {
    if (saveDot) saveDot.style.background = 'var(--success)';
    if (saveText) saveText.textContent = '✓ Profile saved & synchronized to Supabase cloud';
    showToast('Profile saved & synchronized successfully to Supabase cloud!', 'success');
  } else if (res.status === 409) {
    if (saveDot) saveDot.style.background = '#AD252D';
    if (saveText) saveText.textContent = 'Sync conflict. Your edits remain saved on this device.';
    document.getElementById('profile-conflict-review').hidden = false;
    showToast('Another session updated the profile. Your local edits were kept.', 'error');
  } else if (res.offline) {
    if (saveDot) saveDot.style.background = '#F5A623';
    if (saveText) saveText.textContent = 'Saved locally (offline mode)';
    showToast('Profile saved locally (offline mode)', 'info');
  } else {
    if (saveDot) saveDot.style.background = '#F5A623';
    if (saveText) saveText.textContent = 'Saved locally (cloud sync pending)';
    showToast('Profile saved locally (cloud sync pending)', 'info');
  }

  updateProfileCompleteness();
}

document.getElementById("profile-conflict-review").addEventListener("click", async () => {
  if (!window.confirm("Download a private backup of your current persona drafts and load the latest cloud profile?")) return;
  const token = getEffectiveAuthToken();
  if (!token) { showToast("Sign in to review the current cloud profile.", "error"); return; }
  clearTimeout(autoSaveTimer);
  autoSaveTimer = null;
  const draft = { ...allPersonas, [currentPersonaId]: extractCurrentFormProfile() };
  const url = URL.createObjectURL(new Blob([JSON.stringify({ profiles: draft, activeProfileId: currentPersonaId }, null, 2)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "jobxapply-profile-conflict-backup.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  const latest = await loadProfile({ preferServer: true });
  if (!latest || latest.pending || latest.origin === "local" || latest.profile?.encryptedBlob) {
    showToast("The latest profile could not be loaded. Local edits are still available.", "error");
    return;
  }
  allPersonas = latest.profiles || { default: latest.profile };
  currentPersonaId = latest.activeProfileId || "default";
  populateFormFields(allPersonas[currentPersonaId] || {});
  updatePersonaDropdown();
  updateProfileCompleteness();
  document.getElementById("profile-conflict-review").hidden = true;
  document.getElementById("bottom-save-status").textContent = "Loaded the latest cloud profile. Your earlier edits are in the backup.";
});

// ── Deterministic Resume Parser (100% Pure Logic / Regex) ───────────────────
if (window.pdfjsLib) {
  window.pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('assets/vendor/pdfjs-3.11.174/pdf.worker.min.js', location.href).href;
}

const topDropzone = document.getElementById('top-dropzone');
const topFileInput = document.getElementById('top-resume-input');

if (topDropzone && topFileInput) {
  topDropzone.addEventListener('click', () => topFileInput.click());
  topFileInput.addEventListener('change', (e) => handleResumeFile(e.target.files[0]));
  topDropzone.addEventListener('dragover', (e) => { e.preventDefault(); topDropzone.style.borderColor = '#2FDDC4'; });
  topDropzone.addEventListener('dragleave', () => { topDropzone.style.borderColor = 'rgba(47, 221, 196, 0.4)'; });
  topDropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    topDropzone.style.borderColor = 'rgba(47, 221, 196, 0.4)';
    if (e.dataTransfer.files.length) handleResumeFile(e.dataTransfer.files[0]);
  });
}

async function handleResumeFile(file) {
  if (!file) return;
  const importPersona = currentPersonaId;
  const status = document.getElementById('top-dropzone-status');
  if (status) status.textContent = `Analyzing ${file.name}…`;
  try {
    if (file.size > JXA_LayoutNormalizer.MAX_FILE_BYTES) throw new Error('Choose a document smaller than 10 MB.');
    const { text, links } = await JXA_LayoutNormalizer.extractDocumentBytes(file.name, await file.arrayBuffer(), {
      pdf: window.pdfjsLib, docx: window.mammoth
    });
    if (currentPersonaId !== importPersona) throw new Error('The active persona changed. Select the file again for this persona.');
    parseResume(text, file.name, links);
  } catch (error) {
    if (status) status.textContent = error.message;
    showToast(error.message, 'error');
  }
}

function showResumeImportReviewModal(parsedDoc, mergePlan, fileName) {
  const existingModal = document.getElementById('jxa-import-review-modal');
  if (existingModal) existingModal.close();

  const modal = document.createElement('dialog');
  modal.id = 'jxa-import-review-modal';
  modal.className = 'jxa-card';
  modal.setAttribute('aria-labelledby', 'jxa-import-title');
  modal.style.cssText = 'width:min(760px,92vw);max-height:88vh;overflow:auto;color:var(--ink);';
  modal.innerHTML = `
    <h2 id="jxa-import-title">Review resume import</h2>
    <p id="jxa-import-source"></p>
    <p>Select the fields and records to bring into this profile.</p>
    <div id="jxa-import-proposals"></div>
    <p id="jxa-import-status" role="status"></p>
    <div class="jxa-hd-actions">
      <button type="button" id="jxa-imp-cancel" class="jxa-btn-pill jxa-btn-secondary" autofocus>Cancel</button>
      <button type="button" id="jxa-imp-confirm" class="jxa-btn-pill jxa-btn-primary">Import selected</button>
    </div>`;
  modal.querySelector('#jxa-import-source').textContent = fileName || 'Resume';
  const proposals = modal.querySelector('#jxa-import-proposals');
  const choices = [
    ...mergePlan.fieldProposals.filter(item => item.action !== 'unchanged').map(item => ({
      ...item,
      title: item.field,
      detail: item.existingValue ? `Current: ${item.existingValue} · Proposed: ${item.proposedValue}` : item.proposedValue
    })),
    ...mergePlan.recordProposals.map(item => ({
      ...item,
      title: `${item.label}: ${item.title}`,
      detail: (item.entry.bullets || item.entry.items || []).join(' · ') || item.entry.description || item.entry.grade || ''
    }))
  ];
  for (const choice of choices) {
    const label = document.createElement('label');
    label.style.cssText = 'display:flex;align-items:flex-start;gap:10px;padding:10px 0;border-bottom:1px solid var(--hair);';
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = choice.selected;
    choice.checkbox = box;
    const content = document.createElement('span');
    const title = document.createElement('strong');
    title.textContent = choice.title;
    content.append(title);
    for (const detail of [choice.detail, choice.evidence?.sourceText && `Source: ${choice.evidence.sourceText}`]) {
      if (!detail) continue;
      const line = document.createElement('span');
      line.style.cssText = 'display:block;color:var(--mut);white-space:pre-wrap;overflow-wrap:anywhere;';
      line.textContent = detail;
      content.append(line);
    }
    label.append(box, content);
    proposals.append(label);
  }
  document.body.append(modal);
  modal.addEventListener('close', () => modal.remove(), { once: true });
  const cancel = modal.querySelector('#jxa-imp-cancel');
  const submit = modal.querySelector('#jxa-imp-confirm');
  const status = modal.querySelector('#jxa-import-status');
  const reviewPersona = currentPersonaId;
  const reviewSnapshot = JSON.stringify(extractCurrentFormProfile());
  if (!choices.length) {
    status.textContent = 'This resume adds no new information.';
    submit.disabled = true;
  }
  cancel.onclick = () => modal.close();
  submit.onclick = async () => {
    const base = extractCurrentFormProfile();
    if (currentPersonaId !== reviewPersona || JSON.stringify(base) !== reviewSnapshot) {
      status.textContent = 'The profile changed during review. Close this dialog and reopen the import.';
      submit.disabled = true;
      return;
    }
    const selected = choices.filter(item => item.checkbox.checked);
    if (!selected.length) {
      status.textContent = 'Select at least one field or record.';
      return;
    }
    const fields = new Set(selected.filter(item => !item.id).map(item => item.field));
    const records = new Set(selected.filter(item => item.id).map(item => item.id));
    const merged = JXA_ProfileMapper.applyConfirmedMerge(base, mergePlan, fields, records);
    clearTimeout(autoSaveTimer);
    allPersonas[currentPersonaId] = merged;
    populateFormFields(merged);
    updateProfileCompleteness();
    submit.disabled = cancel.disabled = true;
    modal.addEventListener('cancel', event => event.preventDefault(), { once: true });
    status.textContent = 'Saving the selected information…';
    try {
      const result = await saveProfile(merged);
      showToast(result?.syncedToCloud ? 'Imported and synced.' : 'Imported on this device. Cloud sync is pending.', result?.syncedToCloud ? 'success' : 'info');
      modal.close();
    } catch {
      status.textContent = 'The selected information is in the form. Close this dialog and use Save & Sync to retry.';
      cancel.disabled = false;
    }
  };
  modal.showModal();
}

function reviewParsedResume(parsedDoc, fileName) {
  if (parsedDoc?.classification?.docType !== 'resume') {
    showToast('This document could not be identified as a resume. Review the file and try again.', 'error');
    return;
  }
  const plan = JXA_ProfileMapper.computeProfileMergePlan(extractCurrentFormProfile(), parsedDoc);
  showResumeImportReviewModal(parsedDoc, plan, fileName);
}

function parseResume(text, fileName = '', extractedLinks = []) {
  if (!window.JXA_ResumeParser || !window.JXA_ProfileMapper) {
    showToast('Resume import is unavailable. Reload the page and try again.', 'error');
    return;
  }
  const parsedDoc = JXA_ResumeParser.parseResume(text, { destinationHint: 'resume', links: extractedLinks });
  reviewParsedResume(parsedDoc, fileName);
}

// ── Profile Completeness Meter ──────────────────────────────────────────────
function updateProfileCompleteness() {
  const p = extractCurrentFormProfile();

  const hasBasics = Boolean(p.fullName && (p.email || p.phone));
  const hasAcademics = Boolean(p.eduGrad_college || p.edu12_school || p.edu10_school || p.educationEntries?.length || p.education?.length);
  const hasCerts = Boolean(currentCertifications && currentCertifications.length > 0);
  const hasSkills = Boolean(currentSkills && currentSkills.length > 0);
  const hasExperience = Boolean(p.summary || JXA_CareerRecords.read(p, 'experienceList').length || JXA_CareerRecords.read(p, 'projectsList').length);
  const hasVault = Boolean(p.q_why_hire || p.q_why_company || p.q_application_source || p.q_interview_availability || p.q_work_schedule || p.q_travel_availability || (currentCustomSnippets && currentCustomSnippets.length > 0));
  const hasScreening = Boolean(p.workAuthStatus && p.noticePeriodDays);
  const hasSecurity = true;

  setStepIndicator('basics', hasBasics);
  setStepIndicator('academic', hasAcademics);
  setStepIndicator('certifications', hasCerts);
  setStepIndicator('skills', hasSkills);
  setStepIndicator('experience', hasExperience);
  setStepIndicator('vault', hasVault);
  setStepIndicator('screening', hasScreening);
  setStepIndicator('security', hasSecurity);

  const R = (window.JXA_ANALYTICS && typeof window.JXA_ANALYTICS.computeProfileReadiness === 'function')
    ? window.JXA_ANALYTICS.computeProfileReadiness(p)
    : { score: Math.round(([hasBasics, hasAcademics, hasCerts, hasSkills, hasExperience, hasVault, hasScreening, hasSecurity].filter(Boolean).length / 8) * 100) };
  const pct = R.score;

  const bar = document.getElementById('completeness-bar');
  const txt = document.getElementById('completeness-pct');
  const badge = document.getElementById('readiness-badge');

  const legend = document.getElementById('profile-coverage-legend');
  const count = document.getElementById('profile-coverage-count');
  if (bar && legend && count && Array.isArray(R.items)) {
    bar.replaceChildren();
    legend.replaceChildren();
    count.textContent = `${R.doneCount} of ${R.totalCount} checks`;
    const colors = ['#635BFF', '#FF8A3D', '#15BE53', '#F2467C', '#9A6BFF', '#32AADC'];
    for (const [index, item] of R.items.entries()) {
      const color = colors[index % colors.length];
      const segment = document.createElement('span');
      segment.style.flex = String(item.weight);
      segment.style.setProperty('--check-color', color);
      segment.classList.toggle('complete', item.done);
      bar.append(segment);

      const label = document.createElement('span');
      label.classList.toggle('complete', item.done);
      label.style.setProperty('--check-color', color);
      label.append(item.label);
      const status = document.createElement('b');
      status.textContent = item.done ? 'Done' : 'Open';
      label.append(status);
      legend.append(label);
    }
  }
  if (txt) txt.textContent = pct + '%';
  const pDonut = document.getElementById('prof-donut-circle');
  if (pDonut) pDonut.style.strokeDashoffset = (301.59 * (1 - (Math.min(100, Math.max(0, pct)) / 100))).toFixed(2);

  if (badge) {
    if (pct >= 80) {
      badge.textContent = 'Autofill Ready (High)';
      badge.className = 'section-status-badge complete';
    } else if (pct >= 50) {
      badge.textContent = 'Partially Complete';
      badge.className = 'section-status-badge';
    } else {
      badge.textContent = 'Setup Needed';
      badge.className = 'section-status-badge';
    }
  }
}

function setStepIndicator(key, isComplete) {
  const dot = document.getElementById('dot-' + key);
  const badge = document.getElementById('badge-' + key);
  if (dot) {
    if (isComplete) dot.classList.add('complete');
    else dot.classList.remove('complete');
  }
  if (badge && key !== 'basics') {
    if (isComplete) {
      badge.classList.add('complete');
      badge.textContent = 'Completed';
    } else {
      badge.classList.remove('complete');
      badge.textContent = 'Pending';
    }
  }
}

// ── Initial Document Load & Setup ───────────────────────────────────────────
document.addEventListener("DOMContentLoaded", async () => {
  if (typeof window.CareerBridgeSync !== 'undefined' && typeof window.CareerBridgeSync.requireAuth === 'function') {
    const isAuthed = window.CareerBridgeSync.requireAuth();
    if (isAuthed === false) return;
  }

  // Decoupled legacy documents migration
  if (window.CareerBridgeDocsDB && window.CareerBridgeDocsDB.migrateLegacyLocalStorageDocs) {
    window.CareerBridgeDocsDB.migrateLegacyLocalStorageDocs().catch(() => {});
  }

  // 1. Immediately load local profile from localStorage FIRST (Zero data loss guarantee)
  let loadedProfile = null;
  const localProfStr = localStorage.getItem('jxa_local_profile');
  const localProfsStr = localStorage.getItem('jxa_local_profiles');
  const activeId = localStorage.getItem('jxa_active_profile_id') || 'default';

  if (localProfsStr) {
    try {
      allPersonas = JSON.parse(localProfsStr);
      currentPersonaId = activeId;
      loadedProfile = allPersonas[currentPersonaId];
    } catch (e) {}
  } else if (localProfStr) {
    try {
      loadedProfile = JSON.parse(localProfStr);
      allPersonas = { "default": loadedProfile };
      currentPersonaId = "default";
    } catch (e) {}
  }

  populateCareerRows(loadedProfile || {});
  if (loadedProfile && Object.keys(loadedProfile).length > 0) {
    updatePersonaDropdown();
    populateFormFields(loadedProfile);
    updateProfileCompleteness();
  }

  // 2. Fetch server state in background without wiping local state
  try {
    const serverState = await loadProfile();
    if (serverState) {
      if (serverState.syncStatus === 'conflict') document.getElementById('profile-conflict-review').hidden = false;
      const localHasData = loadedProfile && Object.values(loadedProfile).filter(v => v && String(v).trim().length > 0).length > 2;
      const sProf = serverState.profile || (serverState.profiles && serverState.profiles[serverState.activeProfileId]);
      const serverHasData = sProf && Object.values(sProf).filter(v => v && String(v).trim().length > 0).length > 2;

      if (!serverState.pending && (serverHasData || !localHasData) && !autoSaveTimer) {
        if (serverState.profiles && Object.keys(serverState.profiles).length) {
          allPersonas = serverState.profiles;
          currentPersonaId = serverState.activeProfileId || Object.keys(allPersonas)[0];
        } else if (serverState.profile) {
          allPersonas = { "default": serverState.profile };
          currentPersonaId = "default";
        }
        updatePersonaDropdown();
        if (allPersonas[currentPersonaId]) populateFormFields(allPersonas[currentPersonaId]);
        updateProfileCompleteness();
      }
    }
  } catch (err) {
    console.warn("Background server profile sync failed, local data kept intact:", err);
  }
  const saveStatus = document.getElementById('bottom-save-status');
  if (saveStatus?.textContent.trim() === 'Loading profile…') {
    saveStatus.textContent = loadedProfile ? 'Loaded profile from this device' : 'Changes save locally as you edit';
  }
  updateProfileCompleteness();

  const pendingKey = 'jxa_pending_resume_review';
  const pending = sessionStorage.getItem(pendingKey);
  sessionStorage.removeItem(pendingKey);
  if (pending && window.JXA_ProfileMapper) {
    try {
      const { email, document, fileName } = JSON.parse(pending);
      const signedInEmail = localStorage.getItem('jxa_user_email');
      if (signedInEmail && email === signedInEmail) reviewParsedResume(document, fileName);
    } catch {
      showToast('The pending resume review could not be opened.', 'error');
    }
  }

  // 3. Attach auto-save to input & change events across entire form
  const form = document.getElementById('profile-form');
  if (form) {
    form.addEventListener('input', triggerAutoSave);
    form.addEventListener('change', triggerAutoSave);
  }
});

// Real-Time Extension Message Listener
window.addEventListener("jobxapply:populateWebProfile", (e) => {
  const profile = e.detail?.profile;
  if (!profile) return;
  const p = profile.payload ? profile.payload : profile;
  populateFormFields(p);
  allPersonas[currentPersonaId] = extractCurrentFormProfile();
  updateProfileCompleteness();
  showToast("Profile received and populated from JobXApply extension!", "success");
});
