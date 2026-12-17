requireAuth();
renderNav(document.getElementById('main-nav'), 'cover-letter.html');

// Accordion toggle function for Cover Letter Builder
window.toggleAccordion = function(id) {
  const sec = document.getElementById(id);
  if (!sec) return;
  sec.classList.toggle('open');
  sec.querySelector('.accordion-header')?.setAttribute('aria-expanded', String(sec.classList.contains('open')));
  const chevron = sec.querySelector('.accordion-chevron');
  if (chevron) {
    chevron.textContent = sec.classList.contains('open') ? '[ - ]' : '[ + ]';
  }
  setTimeout(fitPreview, 50);
};

const consoleBox = document.getElementById('console');
const genBtn = document.getElementById('gen-btn');
const richPreview = document.getElementById('letter-preview-content');
const latexPreview = document.getElementById('latex-code-content');

let userProfile = {};
let generatedLatex = '';
let autoSaveTimeout = null;

function setSafeRichPreviewHtml(targetEl, rawHtml) {
  if (!targetEl) return;
  const html = String(rawHtml || '');
  if (window.DOMPurify && typeof window.DOMPurify.sanitize === 'function') {
    targetEl.innerHTML = window.DOMPurify.sanitize(html);
    return;
  }
  const template = document.createElement('template');
  template.innerHTML = html;
  targetEl.textContent = template.content.textContent || '';
}

function addLog(text, cls = '') {
  const line = document.createElement('div');
  line.className = 'console-line ' + cls;
  line.textContent = text;
  consoleBox.appendChild(line);
  consoleBox.scrollTop = consoleBox.scrollHeight;
}

// Toggle Enclosure input view
document.getElementById('opt-enclosure').addEventListener('change', (e) => {
  document.getElementById('enclosure-text-row').style.display = e.target.checked ? 'flex' : 'none';
});

// Auto load profile details and sync
(async () => {
  let state = await loadProfile();
  userProfile = state?.profile || {};
  if (!userProfile.fullName && !userProfile.email) {
    try {
      const rawLocal = localStorage.getItem('jxa_local_profile');
      if (rawLocal) {
        userProfile = JSON.parse(rawLocal);
      }
    } catch(e) {}
  }

  const missing = [];
  if (!userProfile.fullName?.trim()) missing.push('Full Name');
  if (!userProfile.email?.trim()) missing.push('Email');
  if (!userProfile.phone?.trim()) missing.push('Phone');

  if (missing.length > 0) {
    document.getElementById('profile-banner').style.display = 'flex';
    addLog('[WARN] Profile registry incomplete: ' + missing.join(', '), 'warn');
  } else {
    addLog('[SYS_LOAD] Profile parameters validated.', 'info');
  }

  // Check if saved Cover Letter state is in the synced profile
  if (userProfile.coverLetter) {
    const cl = userProfile.coverLetter;
    if (cl.templateId) document.getElementById('template-select').value = cl.templateId;
    if (cl.companyName) document.getElementById('company-input').value = cl.companyName;
    if (cl.role) {
      const roleEl = document.getElementById('role-input');
      let exists = false;
      for (const opt of roleEl.options) {
        if (opt.value === cl.role) exists = true;
      }
      if (!exists && cl.role.trim()) {
        const newOpt = new Option(cl.role, cl.role, true, true);
        roleEl.add(newOpt);
      }
      roleEl.value = cl.role;
    }
    if (cl.recipientName) document.getElementById('recipient-name').value = cl.recipientName;
    if (cl.recipientTitle) document.getElementById('recipient-title').value = cl.recipientTitle;
    if (cl.recipientAddress) document.getElementById('recipient-address').value = cl.recipientAddress;
    if (cl.subjectLine) document.getElementById('subject-input').value = cl.subjectLine;
    document.getElementById('opt-subject').checked = !!cl.includeSubject;
    document.getElementById('opt-enclosure').checked = !!cl.includeEnclosure;
    document.getElementById('enclosure-text-row').style.display = cl.includeEnclosure ? 'flex' : 'none';
    if (cl.enclosureText) document.getElementById('enclosure-input').value = cl.enclosureText;
    if (cl.summarySelect) document.getElementById('summary-select').value = cl.summarySelect;
    if (cl.jdText) document.getElementById('jd-input').value = cl.jdText;
    
    if (cl.richText) setSafeRichPreviewHtml(richPreview, cl.richText);
    if (cl.latexCode) {
      generatedLatex = cl.latexCode;
      latexPreview.textContent = cl.latexCode;
    }
    
    updateAtsScore();
    addLog('[SYS_LOAD] Saved cover letter parameters loaded.', 'success');
  } else {
    if (userProfile.targetRole) {
      const roleEl = document.getElementById('role-input');
      let exists = false;
      for (const opt of roleEl.options) {
        if (opt.value === userProfile.targetRole) exists = true;
      }
      if (!exists && userProfile.targetRole.trim()) {
        const newOpt = new Option(userProfile.targetRole, userProfile.targetRole, true, true);
        roleEl.add(newOpt);
      }
      roleEl.value = userProfile.targetRole;
      document.getElementById('subject-input').value = `RE: Application for ${userProfile.targetRole} role`;
    }
  }

  // Check URL parameters for mode or existing draft state
  const urlParams = new URLSearchParams(window.location.search);
  const mode = urlParams.get('mode');
  const hasSavedLetter = userProfile?.coverLetter && (userProfile.coverLetter.companyName || userProfile.coverLetter.role || userProfile.coverLetter.richText);

  if (mode === 'edit') {
    showCoverLetterEditor(false);
  } else {
    showCoverLetterIntake();
  }

  // Register real-time inputs auto-save handlers & live preview refresh
  const syncInputs = [
    'template-select', 'company-input', 'role-input', 'cl-experience-level',
    'recipient-name', 'recipient-title', 'recipient-address', 'subject-input',
    'opt-subject', 'opt-enclosure', 'enclosure-input', 'summary-select', 'jd-input'
  ];
  syncInputs.forEach(id => {
    const el = document.getElementById(id);
    if (el) {
      el.addEventListener('input', () => {
        updateLivePreview();
        triggerAutoSave();
      });
      el.addEventListener('change', () => {
        updateLivePreview();
        triggerAutoSave();
      });
    }
  });

  // Initial live preview render as soon as profile is loaded
  updateLivePreview();

  // Listen for real-time SSE broadcasts from other tabs/devices
  document.addEventListener('jobxapply:profile', (e) => {
    const incomingProfile = getCachedProfileState()?.profile || {};
    if (incomingProfile.coverLetter && !autoSaveTimeout && !coverLetterWriteInFlight) {
      updateFieldsFromSync(incomingProfile.coverLetter);
    }
  });
})();

// ── Screen Mode Controllers & Multi-Stage Generation Pipeline ──────
function showCoverLetterIntake() {
  const intake = document.getElementById("cl-intake-screen");
  const workspace = document.getElementById("cl-workspace-grid");
  if (intake) intake.style.display = "flex";
  if (workspace) workspace.style.display = "none";

  // Pre-fill intake fields from current editor state or user profile
  const companyVal = document.getElementById("company-input")?.value || "";
  const roleVal = document.getElementById("role-input")?.value || userProfile?.targetRole || "";
  const expVal = document.getElementById("cl-experience-level")?.value || "Fresher";
  const tmplVal = "auto";
  const pitchVal = document.getElementById("summary-select")?.value || "custom_role";
  const jdVal = document.getElementById("jd-input")?.value || "";

  if (document.getElementById("intake-cl-company")) document.getElementById("intake-cl-company").value = companyVal;
  if (document.getElementById("intake-cl-role") && roleVal) {
    const roleEl = document.getElementById("intake-cl-role");
    let exists = false;
    for (const opt of roleEl.options) {
      if (opt.value === roleVal) exists = true;
    }
    if (!exists && roleVal.trim()) {
      roleEl.add(new Option(roleVal, roleVal, true, true));
    }
    roleEl.value = roleVal;
  }
  if (document.getElementById("intake-cl-experience")) document.getElementById("intake-cl-experience").value = expVal;
  if (document.getElementById("intake-cl-template")) document.getElementById("intake-cl-template").value = tmplVal;
  if (typeof updateCoverLetterTemplateHint === "function") updateCoverLetterTemplateHint();
  if (document.getElementById("intake-cl-pitch")) document.getElementById("intake-cl-pitch").value = pitchVal;
  if (document.getElementById("intake-cl-jd")) document.getElementById("intake-cl-jd").value = jdVal;

  try {
    window.history.replaceState({}, '', '?mode=new');
  } catch(e) {}
}

function showCoverLetterEditor(shouldFit = true) {
  const intake = document.getElementById("cl-intake-screen");
  const workspace = document.getElementById("cl-workspace-grid");
  if (intake) intake.style.display = "none";
  if (workspace) workspace.style.display = "grid";

  if (shouldFit) {
    setTimeout(fitPreview, 60);
  }

  try {
    window.history.replaceState({}, '', '?mode=edit');
  } catch(e) {}
}

function resolveCoverLetterTemplateId() {
  const raw = document.getElementById("intake-cl-template")?.value || "auto";
  return raw === "auto" ? "01" : raw;
}

function updateCoverLetterTemplateHint() {
  const sel = document.getElementById("intake-cl-template");
  const hint = document.getElementById("intake-cl-tpl-hint");
  if (!sel || !hint) return;
  const resolved = resolveCoverLetterTemplateId();
  hint.textContent = sel.value === "auto" ? `Auto: ${resolved}` : `Template ${resolved}`;
}

function syncCoverLetterIntake() {
  const company = document.getElementById("intake-cl-company")?.value?.trim() || "";
  const role = document.getElementById("intake-cl-role")?.value?.trim() || "";
  const exp = document.getElementById("intake-cl-experience")?.value || "Fresher";
  const template = resolveCoverLetterTemplateId();
  const pitch = document.getElementById("intake-cl-pitch")?.value || "";
  const jd = document.getElementById("intake-cl-jd")?.value?.trim() || "";
  updateCoverLetterTemplateHint();

  if (company && document.getElementById("company-input")) {
    document.getElementById("company-input").value = company;
  }
  if (role && document.getElementById("role-input")) {
    const rEl = document.getElementById("role-input");
    let exists = false;
    for (const opt of rEl.options) {
      if (opt.value === role) exists = true;
    }
    if (!exists && role.trim()) {
      rEl.add(new Option(role, role, true, true));
    }
    rEl.value = role;
    if (document.getElementById("subject-input")) {
      document.getElementById("subject-input").value = `Application for ${role}`;
    }
  }
  if (exp && document.getElementById("cl-experience-level")) {
    document.getElementById("cl-experience-level").value = exp;
  }
  if (template && document.getElementById("template-select")) {
    document.getElementById("template-select").value = template;
  }
  if (pitch && document.getElementById("summary-select")) {
    document.getElementById("summary-select").value = pitch;
  }
  if (jd && document.getElementById("jd-input")) {
    document.getElementById("jd-input").value = jd;
  }

  handleCoverLetterRoleSelection();
}

async function triggerCoverLetterGeneration() {
  syncCoverLetterIntake();

  const company = document.getElementById("company-input")?.value?.trim();
  const role = document.getElementById("role-input")?.value?.trim();

  if (!company && !role) {
    showToast("Please provide Target Company or Position", "error");
    return false;
  }

  updateLivePreview();
  if (autoSaveTimeout) clearTimeout(autoSaveTimeout);
  void persistCoverLetterDraft();
  if (typeof modal !== "undefined" && modal) modal.classList.remove("active");
  showCoverLetterEditor(true);
  return true;
}

// Debounced Cloud Sync Trigger
function triggerAutoSave() {
  if (autoSaveTimeout) clearTimeout(autoSaveTimeout);
  autoSaveTimeout = setTimeout(persistCoverLetterDraft, 1200);
}

async function persistCoverLetterDraft() {
    autoSaveTimeout = null;
    const activeSummarySelect = document.getElementById('summary-select').value;
    const coverLetterData = {
      templateId: document.getElementById('template-select').value,
      companyName: document.getElementById('company-input').value.trim(),
      role: document.getElementById('role-input').value.trim(),
      recipientName: document.getElementById('recipient-name').value.trim(),
      recipientTitle: document.getElementById('recipient-title').value.trim(),
      recipientAddress: document.getElementById('recipient-address').value.trim(),
      subjectLine: document.getElementById('subject-input').value.trim(),
      includeSubject: document.getElementById('opt-subject').checked,
      includeEnclosure: document.getElementById('opt-enclosure').checked,
      enclosureText: document.getElementById('enclosure-input').value.trim(),
      summarySelect: activeSummarySelect,
      jdText: '',
      richText: richPreview.innerHTML,
      latexCode: generatedLatex,
      customRoleSummary: ""
    };
    
    if (!coverLetterData.companyName && !coverLetterData.role) return;
    await writeCoverLetterDraft(coverLetterData);
}

window.addEventListener('beforeprint', () => {
  const target = document.getElementById('cl-print-letter');
  const saved = richPreview.cloneNode(true);
  // Copy the letter's body only. The editable A4 sheet has fixed screen dimensions.
  target.replaceChildren(...saved.childNodes);
});
window.addEventListener('afterprint', () => document.getElementById('cl-print-letter').replaceChildren());

// Update form fields on incoming SSE broadcast
function updateFieldsFromSync(cl) {
  // Only update if user is not currently focusing/editing these inputs
  const focused = document.activeElement;
  
  const updateVal = (id, val) => {
    const el = document.getElementById(id);
    if (el && el !== focused && val !== undefined) {
      if (id === 'role-input') {
        let exists = false;
        for (const opt of el.options) {
          if (opt.value === val) exists = true;
        }
        if (!exists && val.trim()) {
          const newOpt = new Option(val, val, true, true);
          el.add(newOpt);
        }
      }
      el.value = val;
    }
  };
  
  updateVal('template-select', cl.templateId);
  updateVal('company-input', cl.companyName);
  updateVal('role-input', cl.role);
  updateVal('recipient-name', cl.recipientName);
  updateVal('recipient-title', cl.recipientTitle);
  updateVal('recipient-address', cl.recipientAddress);
  updateVal('subject-input', cl.subjectLine);
  
  const checkSub = document.getElementById('opt-subject');
  if (checkSub && checkSub !== focused) checkSub.checked = !!cl.includeSubject;
  
  const checkEnc = document.getElementById('opt-enclosure');
  if (checkEnc && checkEnc !== focused) {
    checkEnc.checked = !!cl.includeEnclosure;
    document.getElementById('enclosure-text-row').style.display = cl.includeEnclosure ? 'flex' : 'none';
  }
  
  updateVal('enclosure-input', cl.enclosureText);
  updateVal('jd-input', cl.jdText);
  
  
  updateVal('summary-select', cl.summarySelect);
  
  if (cl.richText && richPreview !== focused) {
      setSafeRichPreviewHtml(richPreview, cl.richText);
  }
  if (cl.latexCode) {
    generatedLatex = cl.latexCode;
    latexPreview.textContent = cl.latexCode;
  }
  
  updateAtsScore();
}

function onPreviewEdit() {
  updateAtsScore();
  triggerAutoSave();
}

// Helper to escape LaTeX characters
function escapeLatex(str) {
  if (!str) return "";
  const escapeMap = {
    "\\": "\\textbackslash{}",
    "&": "\\&",
    "%": "\\%",
    "$": "\\$",
    "#": "\\#",
    "_": "\\_",
    "{": "\\{",
    "}": "\\}",
    "^": "\\textasciicircum{}",
    "~": "\\textasciitilde{}",
    "<": "\\textless{}",
    ">": "\\textgreater{}",
    "\n": " "
  };
  return String(str)
    .replace(/[\x00-\x08\x0b-\x1f\x7f]/g, "")
    .replace(/[\u2600-\u27BF]|[\u{1F300}-\u{1FAFF}]/gu, "")
    .replace(/[\\&%$#_{}^~<>\n]/g, char => escapeMap[char] ?? "\\" + char);
}

// LaTeX Template Definitions (synchronous client-side compilation for Overleaf-style instant updates)
const LATEX_TEMPLATES = {
  "01": (d) => `\\documentclass[a4paper,11pt]{article}
\\usepackage[a4paper,margin=1.0in]{geometry}
\\usepackage[T1]{fontenc}
\\usepackage{palatino}
\\usepackage{hyperref}
\\setlength{\\parindent}{0pt}
\\setlength{\\parskip}{1em}
\\hypersetup{colorlinks=true, urlcolor=blue}

\\begin{document}

\\begin{flushright}
  \\textbf{${escapeLatex(d.fullName)}}\\\\
  ${escapeLatex(d.email)} \\,|\\, ${escapeLatex(d.phone)}\\\\
  ${escapeLatex(d.linkedinUrl)} \\,|\\, ${escapeLatex(d.portfolioUrl)}\\\\
\\end{flushright}

\\vspace{1em}
${escapeLatex(d.date)}

\\vspace{1em}
${escapeLatex(d.recipientName)}\\\\
${escapeLatex(d.recipientTitle)}\\\\
${escapeLatex(d.companyName)}\\\\
${escapeLatex(d.companyAddress)}

\\vspace{1em}
${d.subjectLine ? `\\textbf{Subject: ${escapeLatex(d.subjectLine)}}` : ''}

\\vspace{1em}
${escapeLatex(d.salutation)}

${escapeLatex(d.openingParagraph)}

${escapeLatex(d.bodyParagraph1)}

${escapeLatex(d.bodyParagraph2)}

${escapeLatex(d.closingParagraph)}

\\vspace{1em}
${escapeLatex(d.signOff)}

\\vspace{2em}
\\textbf{${escapeLatex(d.fullName)}}

\\vspace{2em}
${d.enclosureLine ? `Enclosures: ${escapeLatex(d.enclosureLine)}` : ''}

\\end{document}`,

  "02": (d) => `\\documentclass[a4paper,10pt]{article}
\\usepackage[a4paper,margin=0.9in]{geometry}
\\usepackage[T1]{fontenc}
\\usepackage{helvet}
\\renewcommand{\\familydefault}{\\sfdefault}
\\usepackage{xcolor}
\\usepackage{hyperref}
\\setlength{\\parindent}{0pt}
\\setlength{\\parskip}{0.8em}
\\hypersetup{colorlinks=true, urlcolor=gray}

\\begin{document}

{\\Huge \\textbf{${escapeLatex(d.fullName)}}}\\\\[4pt]
{\\small \\textcolor{gray}{${escapeLatex(d.email)} \\,|\\, ${escapeLatex(d.phone)} \\,|\\, ${escapeLatex(d.linkedinUrl)} \\,|\\, ${escapeLatex(d.portfolioUrl)}}}\\\\
\\rule{\\textwidth}{0.5pt}

\\vspace{1em}
${escapeLatex(d.date)}

\\vspace{0.5em}
\\textbf{${escapeLatex(d.recipientName)}}\\\\
${escapeLatex(d.recipientTitle)} \\,|\\, \\textbf{${escapeLatex(d.companyName)}}\\\\
${escapeLatex(d.companyAddress)}

\\vspace{1em}
${d.subjectLine ? `\\textbf{Subject: ${escapeLatex(d.subjectLine)}}` : ''}

\\vspace{0.5em}
${escapeLatex(d.salutation)}

${escapeLatex(d.openingParagraph)}

${escapeLatex(d.bodyParagraph1)}

${escapeLatex(d.bodyParagraph2)}

${escapeLatex(d.closingParagraph)}

\\vspace{1.5em}
${escapeLatex(d.signOff)}\\\\[1.5em]
\\textbf{${escapeLatex(d.fullName)}}

\\vspace{2em}
${d.enclosureLine ? `Enclosures: ${escapeLatex(d.enclosureLine)}` : ''}

\\end{document}`,

  "05": (d) => `\\documentclass[a4paper,10pt]{article}
\\usepackage[a4paper,margin=0.9in]{geometry}
\\usepackage[T1]{fontenc}
\\usepackage{courier}
\\usepackage{helvet}
\\renewcommand{\\familydefault}{\\sfdefault}
\\usepackage{hyperref}
\\setlength{\\parindent}{0pt}
\\setlength{\\parskip}{0.85em}
\\hypersetup{colorlinks=true, urlcolor=blue}

\\begin{document}

{\\texttt{Console.log("Hello, Senders");}}\\\\
\\textbf{\\Huge ${escapeLatex(d.fullName)}}\\\\
\\texttt{Contact: ${escapeLatex(d.email)} | ${escapeLatex(d.phone)} | ${escapeLatex(d.linkedinUrl)} | ${escapeLatex(d.portfolioUrl)}}\\\\
\\rule{\\textwidth}{1pt}

\\vspace{1em}
${escapeLatex(d.date)}

\\vspace{1em}
${escapeLatex(d.recipientName)} \\\\
${escapeLatex(d.recipientTitle)} \\\\
\\textbf{${escapeLatex(d.companyName)}} \\\\
${escapeLatex(d.companyAddress)}

\\vspace{1em}
${d.subjectLine ? `\\textbf{Subject: ${escapeLatex(d.subjectLine)}}` : ''}

\\vspace{1em}
${escapeLatex(d.salutation)}

${escapeLatex(d.openingParagraph)}

${escapeLatex(d.bodyParagraph1)}

${escapeLatex(d.bodyParagraph2)}

${escapeLatex(d.closingParagraph)}

\\vspace{1.5em}
${escapeLatex(d.signOff)}\\\\[2em]
\\textbf{${escapeLatex(d.fullName)}}

\\vspace{2em}
${d.enclosureLine ? `Enclosures: ${escapeLatex(d.enclosureLine)}` : ''}

\\end{document}`
};

// Build current letter data payload
function getCoverLetterPayloadData() {
  const company = document.getElementById('company-input')?.value.trim() || '';
  const savedTargets = Array.isArray(userProfile.targetRoles) ? userProfile.targetRoles : String(userProfile.targetRoles || '').split(',');
  const role = document.getElementById('role-input')?.value.trim() || userProfile.targetRole || savedTargets.find(item => typeof item === 'string' && item.trim()) || '';
  const templateId = document.getElementById('template-select')?.value || '01';
  const today = new Date().toLocaleDateString('en-US', { day: 'numeric', month: 'long', year: 'numeric' });

  const input = id => document.getElementById(id)?.value.trim() || '';
  const letter = JXA_CoverLetterContent.create(userProfile, {
    role,
    companyName: company,
    recipientName: input('recipient-name'),
    recipientTitle: input('recipient-title'),
    recipientAddress: input('recipient-address'),
    subjectLine: document.getElementById('opt-subject')?.checked ? input('subject-input') || undefined : '',
    tone: input('summary-select'),
    experienceLevel: input('cl-experience-level') || userProfile.employmentStatus
  });
  return {
    ...letter, templateId, date: today,
    enclosureLine: document.getElementById('opt-enclosure')?.checked ? input('enclosure-input') : ''
  };
}

// Live Overleaf-style reactive compiler
function updateLivePreview() {
  const data = getCoverLetterPayloadData();
  renderRichPreview(data);

  // Generate corresponding LaTeX code instantly
  const latexGen = LATEX_TEMPLATES[data.templateId] || LATEX_TEMPLATES["01"];
  generatedLatex = latexGen(data);
  if (latexPreview) {
    latexPreview.textContent = generatedLatex;
  }

  updateAtsScore();
}

function handleCoverLetterRoleSelection() {
  const role = document.getElementById('role-input').value.trim();
  if (role) document.getElementById('subject-input').value = 'Application for ' + role;
  updateLivePreview();
  triggerAutoSave();
}

function applyPredefinedSummary() {
  const val = document.getElementById('summary-select').value;
  if (val) {
    addLog(`[UI_INPUT] Applied pitch summary preset: ${val}`);
  }
  updateLivePreview();
  triggerAutoSave();
}

// Tailor Button trigger - generates high-fidelity server version and syncs
genBtn.addEventListener('click', async () => {
  const data = getCoverLetterPayloadData();
  const company = data.companyName;
  const role = document.getElementById('role-input').value.trim();
  
  if (!company && !role) {
    addLog('[WARN] Company Name and Position are required.', 'warn');
    showToast('Please enter Company Name and Role', 'error');
    return;
  }

  genBtn.disabled = true;
  consoleBox.innerHTML = '';
  addLog('[API_POST] Sending tailored payload to JobXApply sync-server...');

  const payload = {
    templateId: data.templateId,
    data: data
  };

  try {
    const headers = {
      'Content-Type': 'application/json',
      'Authorization': 'Bearer ' + localStorage.getItem('jxa_token')
    };

    const res = await fetch(`${SYNC_API}/cover-letter/generate`, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload)
    });

    if (res.ok) {
      const resData = await res.json();
      if (resData.latex) {
        generatedLatex = resData.latex;
        latexPreview.textContent = generatedLatex;
      }
      addLog('[SUCCESS] Tailored cover letter verified from server.', 'success');
      showToast('Cover letter tailored & verified successfully!');
    } else if (res.status === 403) {
      const errData = await res.json().catch(() => ({}));
      addLog(`[PRO REQUIRED] ${errData.error || 'Upgrade to Pro to unlock this template or more exports.'}`, 'warn');
      if (window.JobXApplyPaywall) {
        window.JobXApplyPaywall.show({
          title: errData.code === 'QUOTA_EXCEEDED' ? 'Monthly Cover Letter Limit Reached' : 'Pro Cover Letter Template',
          message: errData.error || 'Upgrade to JobXApply Pro for all 10 templates and unlimited monthly exports.',
          featureKey: 'cover_letter'
        });
      }
      return;
    } else {
      updateLivePreview();
      addLog('[INFO] Generated locally via client engine.', 'info');
      showToast('Letter updated.');
    }
    triggerAutoSave();
  } catch (err) {
    console.error(err);
    updateLivePreview();
    addLog(`[OFFLINE] Rendered locally: ${err.message}`, 'info');
  } finally {
    genBtn.disabled = false;
  }
});

const CL_TEMPLATE_CATALOG = [
  { id: '01', name: 'Classic Corporate', sub: 'Palatino Serif · Right Header', free: true },
  { id: '02', name: 'Modern Minimalist', sub: 'Sans-Serif · Indigo Accent', free: false },
  { id: '03', name: 'Narrative Storyteller', sub: 'Charter Serif · Centered', free: false },
  { id: '04', name: 'Executive Strategist', sub: 'Serif · Split Header', free: false },
  { id: '05', name: 'Technical Developer', sub: 'Mono Header · Structured', free: false },
  { id: '06', name: 'Bold & Impactful', sub: 'Heavy Rule · High Contrast', free: false },
  { id: '07', name: 'Academic Formal', sub: 'Traditional Serif · Compact', free: false },
  { id: '08', name: 'Startup Builder', sub: 'Clean Sans · Role Pill', free: false },
  { id: '09', name: 'Career Transition', sub: 'Serif · Full-Width Rule', free: false },
  { id: '10', name: 'Executive Referral', sub: 'Right Header · Salutation Callout', free: false }
];

function buildCoverLetterHtml(data) {
  const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  data = Object.fromEntries(Object.entries(data).map(([field, value]) =>
    [field, String(value ?? "").replace(/[&<>"']/g, character => entities[character])]));
  const id = String(data.templateId || '01');
  const serif = "font-family: Georgia, 'Times New Roman', serif;";
  const sans = "font-family: 'Geist', -apple-system, BlinkMacSystemFont, sans-serif;";
  const mono = "font-family: 'Geist Mono', ui-monospace, monospace;";
  const fontStyle = ['01', '03', '04', '07', '09', '10'].includes(id) ? serif : sans;

  const links = [data.email, data.phone, data.linkedinUrl, data.portfolioUrl].filter(Boolean).join(' · ');
  let headerHtml = '';

  if (id === '02') {
    headerHtml = `<div style="border-left:4px solid #5B4BFF; padding-left:14px; margin-bottom:22px;">
      <div style="font-size:18px; font-weight:700; color:#0A1630; letter-spacing:-0.02em;">${data.fullName}</div>
      <div style="font-size:11.5px; color:#5B6478; margin-top:3px;">${links}</div>
    </div>`;
  } else if (id === '03' || id === '07') {
    headerHtml = `<div style="text-align:center; margin-bottom:22px; padding-bottom:14px; border-bottom:1px solid #CBD5E1;">
      <div style="font-size:18px; font-weight:700; color:#0F172A; letter-spacing:0.02em;">${data.fullName}</div>
      <div style="font-size:11.5px; color:#475569; margin-top:4px;">${links}</div>
    </div>`;
  } else if (id === '04') {
    headerHtml = `<div style="display:flex; justify-content:space-between; align-items:flex-end; border-top:3px solid #0A1630; border-bottom:1px solid #CBD5E1; padding:12px 0; margin-bottom:22px;">
      <div>
        <div style="font-size:18px; font-weight:700; color:#0A1630;">${data.fullName}</div>
        <div style="font-size:11.5px; color:#475569;">${[data.email, data.phone].filter(Boolean).join(' · ')}</div>
      </div>
      <div style="text-align:right; font-size:11px; color:#64748B;">
        ${data.linkedinUrl ? `<div>${data.linkedinUrl}</div>` : ''}
        ${data.portfolioUrl ? `<div>${data.portfolioUrl}</div>` : ''}
      </div>
    </div>`;
  } else if (id === '05') {
    headerHtml = `<div style="background:#F8FAFC; border:1px solid #E2E8F0; border-radius:6px; padding:12px 14px; margin-bottom:20px; ${mono}">
      <div style="font-size:15px; font-weight:700; color:#0F172A;">${data.fullName}</div>
      <div style="font-size:11px; color:#475569; margin-top:3px;">${links}</div>
    </div>`;
  } else if (id === '06') {
    headerHtml = `<div style="border-top:4px solid #0F172A; padding-top:12px; margin-bottom:22px;">
      <div style="font-size:19px; font-weight:800; text-transform:uppercase; letter-spacing:0.04em; color:#0F172A;">${data.fullName}</div>
      <div style="font-size:11.5px; font-weight:600; color:#334155; margin-top:4px;">${links}</div>
    </div>`;
  } else if (id === '08') {
    headerHtml = `<div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid #E2E8F0; padding-bottom:12px; margin-bottom:20px;">
      <div>
        <div style="font-size:17px; font-weight:700; color:#0A1630;">${data.fullName}</div>
        <div style="font-size:11.5px; color:#64748B;">${[data.email, data.phone].filter(Boolean).join(' · ')}</div>
      </div>
      <span style="font-size:10.5px; font-weight:600; color:#5B4BFF; background:#EEF2FF; padding:4px 9px; border-radius:999px;">Candidate Application</span>
    </div>`;
  } else if (id === '09') {
    headerHtml = `<div style="text-align:center; margin-bottom:20px;">
      <div style="font-size:18px; font-weight:700; color:#0A2540;">${data.fullName}</div>
      <div style="font-size:11.5px; color:#475569; margin:4px 0 10px;">${links}</div>
      <div style="height:2px; background:linear-gradient(90deg, transparent, #0A2540, transparent);"></div>
    </div>`;
  } else {
    headerHtml = `<div style="text-align:right; margin-bottom:20px; border-bottom:1.5px solid #e2e8f0; padding-bottom:12px;">
      <strong style="font-size:16px; letter-spacing:0.02em; color:#0A2540;">${data.fullName}</strong><br>
      <span style="font-size:12px; color:#475569;">${[data.email, data.phone].filter(Boolean).join(' · ')}</span><br>
      ${data.linkedinUrl ? `<span style="font-size:11px; color:#64748b;">${data.linkedinUrl}</span><br>` : ''}
      ${data.portfolioUrl ? `<span style="font-size:11px; color:#64748b;">${data.portfolioUrl}</span>` : ''}
    </div>`;
  }

  const subjectAccent = id === '02' || id === '08' ? '#5B4BFF' : (id === '10' ? '#0D8A3B' : '#0A2540');
  const compact = id === '07' ? 'line-height:1.52; font-size:12.5px;' : 'line-height:1.55; font-size:14px;';

  return `
    <div style="${fontStyle} ${compact} color:#1a1a1a;">
      ${headerHtml}
      <div style="margin-bottom:12px; font-size:12px; color:#475569;">${data.date}</div>
      ${[data.recipientName && `<strong>${data.recipientName}</strong>`, data.recipientTitle,
          data.companyName && `<strong>${data.companyName}</strong>`, data.companyAddress].some(Boolean)
        ? `<div style="margin-bottom:16px; font-size:12.5px; color:#1e293b;">${[
          data.recipientName && `<strong>${data.recipientName}</strong>`, data.recipientTitle,
          data.companyName && `<strong>${data.companyName}</strong>`, data.companyAddress
        ].filter(Boolean).join('<br>')}</div>` : ''}
      ${data.subjectLine ? `
        <div style="margin-bottom:14px; font-weight:700; font-size:12.5px; letter-spacing:0.02em; color:#0A2540; border-left:3px solid ${subjectAccent}; padding-left:9px;">
          Subject: ${data.subjectLine}
        </div>` : ''}
      <div style="margin-bottom:12px; font-weight:600; color:#1e293b;">${data.salutation}</div>
      <p style="margin-bottom:12px; color:#334155; text-align:left;">${data.openingParagraph}</p>
      ${data.bodyParagraph1 ? `<p style="margin-bottom:12px; color:#334155; text-align:left;">${data.bodyParagraph1}</p>` : ""}
      ${data.bodyParagraph2 ? `<p style="margin-bottom:12px; color:#334155; text-align:left;">${data.bodyParagraph2}</p>` : ""}
      <p style="margin-bottom:12px; color:#334155; text-align:left;">${data.closingParagraph}</p>
      <div style="margin-top:20px; margin-bottom:16px; font-size:13px; color:#1e293b;">
        ${data.signOff}<br><br>
        <strong style="font-size:14px; color:#0A2540;">${data.fullName}</strong>
      </div>
      ${data.enclosureLine ? `
        <div style="font-size:11px; color:#64748b; border-top:1px dashed #cbd5e1; padding-top:8px; margin-top:14px;">
          Enclosures: ${data.enclosureLine}
        </div>` : ''}
    </div>
  `;
}

function renderRichPreview(data) {
  const html = buildCoverLetterHtml(data);
  setSafeRichPreviewHtml(richPreview, html);
  setTimeout(fitPreview, 10);
}

function renderCoverLetterTemplateGalleries() {
  const intakeSel = document.getElementById('intake-cl-template');
  const editorSel = document.getElementById('template-select');
  const resolvedIntake = typeof resolveCoverLetterTemplateId === 'function' ? resolveCoverLetterTemplateId() : '01';
  const activeId = (editorSel && editorSel.value) || resolvedIntake || '01';
  if (typeof updateCoverLetterTemplateHint === 'function') updateCoverLetterTemplateHint();

  const editorStrip = document.getElementById('editor-cl-template-strip');
  if (editorStrip) {
    editorStrip.innerHTML = '';
    CL_TEMPLATE_CATALOG.forEach((tpl) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.setAttribute('aria-pressed', String(tpl.id === activeId));
      btn.title = tpl.name + ' (' + tpl.sub + ')';
      btn.append(`${tpl.id} ${tpl.name}`);
      const badge = document.createElement('span');
      badge.className = 'studio-template-tier' + (tpl.free ? ' free' : '');
      badge.textContent = tpl.free ? 'Free' : 'Pro';
      btn.append(badge);
      btn.onclick = () => {
        if (editorSel) editorSel.value = tpl.id;
        if (intakeSel) intakeSel.value = tpl.id;
        for (const card of editorStrip.children) card.setAttribute('aria-pressed', String(card === btn));
        updateCoverLetterTemplateHint();
        if (typeof updateLivePreview === 'function') updateLivePreview();
        if (typeof triggerAutoSave === 'function') triggerAutoSave();
      };
      editorStrip.appendChild(btn);
    });
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const intakeSel = document.getElementById('intake-cl-template');
  const editorSel = document.getElementById('template-select');
  if (intakeSel) intakeSel.addEventListener('change', () => {
    const resolved = typeof resolveCoverLetterTemplateId === 'function' ? resolveCoverLetterTemplateId() : (intakeSel.value === 'auto' ? '02' : intakeSel.value);
    if (editorSel) editorSel.value = resolved;
    renderCoverLetterTemplateGalleries();
  });
  if (editorSel) editorSel.addEventListener('change', () => {
    if (intakeSel && intakeSel.value !== 'auto') intakeSel.value = editorSel.value;
    renderCoverLetterTemplateGalleries();
    if (typeof updateLivePreview === 'function') updateLivePreview();
  });
  renderCoverLetterTemplateGalleries();
});

// Tabs Switcher
function switchTab(tab) {
  document.querySelectorAll('.tab-btn').forEach(btn => btn.classList.remove('active'));
  document.querySelectorAll('.preview-container').forEach(c => c.classList.remove('active'));
  
  if (tab === 'rich') {
    document.querySelector('.tab-btn[data-cl-tab="rich"]').classList.add('active');
    document.getElementById('tab-rich').classList.add('active');
    setTimeout(fitPreview, 10);
  } else {
    document.querySelector('.tab-btn[data-cl-tab="latex"]').classList.add('active');
    document.getElementById('tab-latex').classList.add('active');
  }
}

let userZoomScale = null;

function changeZoom(delta) {
  const container = document.getElementById('tab-rich');
  const sheet = document.getElementById('letter-preview-content');
  if (!container || !sheet) return;

  let current = userZoomScale ?? getCoverLetterFitScale(container, sheet);
  current = Math.max(0.15, Math.min(1.8, Math.round((current + delta) * 20) / 20));
  userZoomScale = current;

  applyZoom(userZoomScale, container, sheet);
}

function resetZoomToFit() {
  const container = document.getElementById('tab-rich');
  const sheet = document.getElementById('letter-preview-content');
  if (!container || !sheet) return;

  userZoomScale = null;
  fitPreview();
}

function getCoverLetterFitScale(container, sheet) {
  const style = getComputedStyle(container);
  const width = container.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  const naturalWidth = parseFloat(getComputedStyle(sheet).width);
  return Math.min(1, Math.max(.15, (width - 2) / naturalWidth));
}

function applyZoom(scale, container, sheet) {
  // CSS zoom changes layout bounds, so the scrollport follows the actual paper size.
  sheet.style.zoom = String(scale);
  const frame = sheet.parentElement;
  frame.style.width = Math.ceil(parseFloat(getComputedStyle(sheet).width) * scale) + 'px';

  const zoomDisplay = document.getElementById('cl-zoom-display');
  if (zoomDisplay) {
    zoomDisplay.textContent = `${Math.round(scale * 100)}%`;
  }
}

function fitPreview() {
  const container = document.getElementById('tab-rich');
  const sheet = document.getElementById('letter-preview-content');
  if (!container || !sheet) return;
  if (container.clientWidth && sheet.offsetWidth) {
    applyZoom(userZoomScale ?? getCoverLetterFitScale(container, sheet), container, sheet);
  }
}

// Observe container resize smoothly
const previewContainerEl = document.getElementById('tab-rich');
if (previewContainerEl && window.ResizeObserver) {
  new ResizeObserver(() => {
    fitPreview();
  }).observe(previewContainerEl);
}

window.toggleExportMenu = function(e) {
  e.stopPropagation();
  const m = document.getElementById('cl-export-menu');
  if (m) m.style.display = m.style.display === 'block' ? 'none' : 'block';
};
window.addEventListener('click', () => {
  const m = document.getElementById('cl-export-menu');
  if (m) m.style.display = 'none';
});

window.addEventListener('resize', fitPreview);
setTimeout(fitPreview, 100);

// Copy LaTeX code
function copyLatexCode() {
  if (!generatedLatex) {
    showToast('Generate a cover letter first.', 'error');
    return;
  }
  navigator.clipboard.writeText(generatedLatex);
  showToast('LaTeX source code copied to clipboard!', 'success');
}

// Download .tex File
function downloadLatexFile() {
  if (!generatedLatex) {
    showToast('Generate a cover letter first.', 'error');
    return;
  }
  const blob = new Blob([generatedLatex], { type: 'text/plain' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'tailored_cover_letter.tex';
  a.click();
  URL.revokeObjectURL(a.href);
  showToast('LaTeX file downloaded.', 'success');
}

// Download Plain Text
function exportText() {
  const text = richPreview.innerText;
  if (!text.trim() || text.startsWith('[Generate a tailored')) {
    showToast('Generate a cover letter first.', 'error');
    return;
  }
  // Record telemetry in background
  try {
    const syncUrl = window.CareerBridgeSync?.SYNC_API || "https://jobxapply-backend.onrender.com/api";
    fetch(`${syncUrl}/telemetry/hit`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ metric: "coverLetters" })
    }).catch(() => {});
  } catch(e) {}
  const blob = new Blob([text], { type: 'text/plain' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'tailored_cover_letter.txt';
  a.click();
  URL.revokeObjectURL(a.href);
  showToast('TXT document downloaded.', 'success');
}

// Live ATS Score Matching
function updateAtsScore() {
  const jdRaw = '';
  const jdText = jdRaw.toLowerCase();
  const letterRaw = richPreview.innerText.trim();
  const letterText = letterRaw.toLowerCase();
  
  if (!jdText) {
    document.getElementById('ats-score-badge').innerText = '0%';
    document.getElementById('ats-score-bar').style.width = '0%';
    document.getElementById('ats-suggestions').innerHTML = '<li>Paste a Job Description to compute real-time ATS match rating.</li>';
    return;
  }
  
  let uniqueJdKeywords = [];
  let matched = 0;
  const missingKeywords = [];
  if (window.JXA_JdParser && window.JXA_SkillTaxonomy && window.JXA_AtsMatcher) {
    const parsedJd = window.JXA_JdParser.parseJobDescription(jdRaw);
    const letterSkills = window.JXA_SkillTaxonomy.extractSkillsFromText(letterRaw).map(s => s.canonical);
    const matchRes = window.JXA_AtsMatcher.matchResumeToJd({
      rawText: letterRaw,
      skills: letterSkills
    }, parsedJd);
    uniqueJdKeywords = [...new Set([...(parsedJd.requiredSkills || []), ...(parsedJd.preferredSkills || []), ...(parsedJd.unspecifiedSkills || [])])];
    matched = (matchRes.matchedRequired || []).length + (matchRes.matchedPreferred || []).length;
    missingKeywords.push(...(matchRes.missingRequired || []), ...(matchRes.missingPreferred || []));
  } else {
    const jdWords = jdText.match(/\b[a-z]{4,15}\b/g) || [];
    uniqueJdKeywords = [...new Set(jdWords)];
    uniqueJdKeywords.slice(0, 15).forEach(word => {
      if (letterText.includes(word)) {
        matched++;
      } else {
        missingKeywords.push(word);
      }
    });
  }
  
  const checks = [];
  let structurePoints = 0;
  
  if (document.getElementById('company-input').value.trim()) { structurePoints += 15; } else { checks.push('Add Company Name'); }
  if (document.getElementById('recipient-name').value.trim()) { structurePoints += 10; } else { checks.push('Add Recipient Name'); }
  if (document.getElementById('recipient-address').value.trim()) { structurePoints += 15; } else { checks.push('Add Recipient Address'); }
  if (letterText.length > 300) { structurePoints += 20; } else { checks.push('Extend body paragraph details'); }
  if (letterText.includes('sincerely') || letterText.includes('regards')) { structurePoints += 10; } else { checks.push('Add formal sign-off (Sincerely)'); }
  
  const denom = Math.max(1, Math.min(uniqueJdKeywords.length, 15));
  const keywordWeight = uniqueJdKeywords.length > 0 ? Math.min(30, (matched / denom) * 30) : 30;
  const totalScore = Math.round(structurePoints + keywordWeight);
  const finalScore = Math.min(Math.max(totalScore, 5), 100);
  
  document.getElementById('ats-score-badge').innerText = `${finalScore}%`;
  document.getElementById('ats-score-bar').style.width = `${finalScore}%`;
  
  const bar = document.getElementById('ats-score-bar');
  if (finalScore >= 80) {
    bar.style.backgroundColor = 'var(--success)';
  } else if (finalScore >= 60) {
    bar.style.backgroundColor = '#635BFF';
  } else {
    bar.style.backgroundColor = 'var(--alert)';
  }
  
  const suggestionsEl = document.getElementById('ats-suggestions');
  if (suggestionsEl) {
    const nodes = checks.map(c => {
      const li = document.createElement('li');
      li.style.color = 'var(--alert)';
      li.textContent = ' ' + String(c);
      return li;
    });
    const kwLi = document.createElement('li');
    if (missingKeywords.length > 0) {
      kwLi.style.color = '#5F7089';
      kwLi.appendChild(document.createTextNode(' Incorporate keywords from job requirements: '));
      const strong = document.createElement('strong');
      strong.textContent = missingKeywords.slice(0, 5).map(k => String(k || '')).join(', ');
      kwLi.appendChild(strong);
    } else {
      kwLi.style.color = 'var(--success)';
      kwLi.textContent = ' Matches all target requirements!';
    }
    nodes.push(kwLi);
    suggestionsEl.replaceChildren(...nodes);
  }
}
