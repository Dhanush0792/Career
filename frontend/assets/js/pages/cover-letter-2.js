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

// Role Library same as Resume Builder
const ROLE_SUMMARIES = {
  sde: {
    student: {
      summary: "Proactive Computer Science student with strong fundamentals in data structures, algorithms, and full-stack software development. Proficient in designing responsive web applications and writing clean, scalable, object-oriented code. Seeking an entry-level Software Development Engineer role to build high-performance systems."
    },
    fresher: {
      summary: "Goal-driven Computer Science graduate equipped with robust programming capabilities in modern frameworks and backend API design. Demonstrated competence through academic capstone projects, clean architecture practices, and unit testing. Seeking an entry-level SDE role to engineer resilient software solutions."
    },
    experienced: {
      summary: "Results-oriented Software Development Engineer with extensive experience architecting distributed systems, scalable microservices, and high-throughput APIs. Proven track record of optimizing database performance, improving latency by 35%, and leading Agile engineering sprints to deliver mission-critical software."
    }
  },
  junior_developer: {
    student: {
      summary: "Enthusiastic developer student skilled in modern web technologies including JavaScript, HTML5, CSS3, and Git version control. Experienced in collaborating on team coding projects, translating wireframes into functional interfaces, and debugging fullstack code. Eager to contribute to rapid development cycles."
    },
    fresher: {
      summary: "Adaptable Junior Developer with foundational expertise in frontend and backend software development and relational databases. Quick learner adept at code reviews, continuous integration pipelines, and component-driven development. Dedicated to delivering clean, maintainable code within engineering teams."
    },
    experienced: {
      summary: "Dynamic Junior Developer with demonstrated hands-on experience building production features, resolving critical bugs, and integrating third-party RESTful APIs. Adept at cross-functional teamwork, Agile development, and implementing responsive UI components with high test coverage."
    }
  },
  java_python_c_cpp: {
    student: {
      summary: "Analytical engineering student focused on low-level systems programming, object-oriented software engineering, and multithreaded design. Highly proficient in Java, Python, and C/C++ with experience creating high-efficiency algorithms and data pipelines. Seeking a core software developer opportunity."
    },
    fresher: {
      summary: "Motivated software engineering graduate with specialized proficiency in Java, Python, and C++ application design. Solid understanding of memory management, database connectivity, and backend system optimization. Eager to engineer high-reliability, enterprise-grade software products."
    },
    experienced: {
      summary: "Senior backend developer specializing in core Java, Python microservices, and high-concurrency C/C++ systems engineering. Proven success in reducing memory footprints, architecting fault-tolerant backend infrastructure, and integrating cloud computing pipelines for enterprise scale."
    }
  },
  content_manager: {
    student: {
      summary: "Creative communications and marketing student skilled in content strategy, digital copy writing, and multi-channel publication. Experienced in leveraging analytics to refine brand voice, optimize user engagement, and produce compelling multimedia assets across social platforms."
    },
    fresher: {
      summary: "Resourceful Content Manager graduate with strong expertise in editorial planning, SEO content optimization, and digital campaign execution. Proven ability to produce data-backed narratives, improve organic search reach, and maintain unified brand messaging across digital touchpoints."
    },
    experienced: {
      summary: "Strategic Content Manager with extensive background orchestrating comprehensive editorial calendars, enterprise CMS workflows, and high-converting marketing campaigns. Track record of growing organic search traffic by 40% and aligning content outputs with company revenue targets."
    }
  },
  video_editor: {
    student: {
      summary: "Visual storytelling student proficient in Adobe Premiere Pro, After Effects, DaVinci Resolve, and audio mastering. Skilled in creating dynamic short-form videos, pacing narratives, and applying color grading to maximize digital viewer retention across modern platforms."
    },
    fresher: {
      summary: "Creative Video Editor and motion designer skilled in end-to-end post-production, sound design, and promotional video creation. Highly proficient in pacing, visual effects, and exporting multi-platform assets that drive high viewer engagement metrics."
    },
    experienced: {
      summary: "Accomplished Video Editor with extensive experience delivering commercial-grade video campaigns, high-retention social content, and advanced motion graphics. Proven ability to lead post-production pipelines, manage visual asset libraries, and enhance brand identity through compelling visual media."
    }
  },
  senior_developer: {
    student: {
      summary: "Advanced graduate researcher in computer systems and software architecture, skilled in distributed cloud computing and scalable algorithms. Experienced in leading open-source projects, mentoring junior developers, and designing fault-tolerant prototypes for complex engineering domains."
    },
    fresher: {
      summary: "High-achieving computer science master's graduate with in-depth knowledge of distributed computing, cloud microservices, and system reliability engineering. Eager to take ownership of end-to-end feature delivery, architectural reviews, and high-impact technology implementations."
    },
    experienced: {
      summary: "Strategic Senior Developer and Technical Architect with proven history of leading engineering squads, spearheading cloud migrations, and establishing scalable engineering standards. Expert in reducing cloud infrastructure costs, designing decoupled microservices, and mentoring engineering teams."
    }
  },
  marketing: {
    student: {
      summary: "Data-informed business marketing student skilled in digital advertising, social media analytics, and campaign funnel optimization. Experienced in conducting customer market research, A/B testing ad creatives, and crafting targeted email marketing sequences to boost conversion rates."
    },
    fresher: {
      summary: "Proactive Marketing graduate with strong analytical skills in Google Analytics, paid search, SEO strategy, and inbound lead generation. Adept at building customer acquisition funnels, managing campaign budgets, and translating performance data into actionable growth strategies."
    },
    experienced: {
      summary: "Performance Marketing Specialist with proven background driving multi-channel growth, customer acquisition, and ROI optimization. Track record of scaling digital marketing budgets, increasing customer lifetime value by 25%, and launching viral brand awareness campaigns."
    }
  },
  customer_care: {
    student: {
      summary: "Empathetic student communicator with exceptional interpersonal skills, active listening capabilities, and conflict resolution techniques. Passionate about delivering memorable customer experiences, managing ticketing workflows, and solving user queries with high accuracy and speed."
    },
    fresher: {
      summary: "Customer-first graduate equipped with strong verbal and written communication skills and CRM software proficiency. Skilled in handling complex customer inquiries, providing proactive troubleshooting, and maintaining top-tier customer satisfaction ratings."
    },
    experienced: {
      summary: "Dedicated Customer Care Specialist and Team Lead with deep experience managing support operations, reducing ticket resolution time by 30%, and coaching support agents. Expert in escalation management, CRM workflows, and driving long-term customer retention."
    }
  },
  business_executive: {
    student: {
      summary: "Strategic management student focused on corporate finance, sales pipeline development, and market penetration models. Skilled in analyzing competitive landscapes, drafting client pitch decks, and identifying operational cost-saving opportunities."
    },
    fresher: {
      summary: "Ambitious Business graduate with strong competencies in business analytics, B2B client communications, and strategic planning. Eager to drive revenue growth, cultivate strategic client relationships, and optimize daily operational execution."
    },
    experienced: {
      summary: "Results-driven Business Operations Executive with background leading revenue strategy, corporate partnerships, and operational scaling. Proven track record of closing high-value client contracts, streamlining internal processes, and exceeding annual growth targets."
    }
  }
};

const PREDEFINED_SUMMARIES = {
  technical: "I would welcome the chance to discuss how my skills could contribute to the technical work of your team.",
  executive: "I would value a discussion about the team's priorities and where I could contribute.",
  narrative: "I would welcome a conversation about what drew me to this opportunity and how my background relates to the work.",
  pivot: "I would welcome a chance to explain how my existing skills could transfer to this role."
};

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
    
    if (cl.richText) richPreview.innerHTML = (window.DOMPurify ? DOMPurify.sanitize(cl.richText) : cl.richText);
    if (cl.latexCode) {
      generatedLatex = cl.latexCode;
      latexPreview.textContent = cl.latexCode;
    }
    
    // Rerender pre-defined summaries list if custom_role is populated
    if (cl.customRoleSummary) {
      PREDEFINED_SUMMARIES["custom_role"] = cl.customRoleSummary;
      const displayRole = String(cl.role || "Preset").replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
      document.getElementById('summary-select').innerHTML = `
        <option value="">-- Choose pre-defined summaries --</option>
        <option value="custom_role" ${cl.summarySelect === 'custom_role' ? 'selected' : ''}>${displayRole} Summary Preset</option>
        <option value="technical" ${cl.summarySelect === 'technical' ? 'selected' : ''}>Technical Focus (React, Node, Cloud architecture)</option>
        <option value="executive" ${cl.summarySelect === 'executive' ? 'selected' : ''}>Managerial & Executive Focus (Metrics, strategy, scaling)</option>
        <option value="narrative" ${cl.summarySelect === 'narrative' ? 'selected' : ''}>Storyteller Hook (Self-taught journey, user-centric engineering)</option>
        <option value="pivot" ${cl.summarySelect === 'pivot' ? 'selected' : ''}>Career Transition (Transferable skills, adaptability)</option>
      `;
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
    if (incomingProfile.coverLetter) {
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
  const pitchVal = document.getElementById("summary-select")?.value || "technical";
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
      document.getElementById("subject-input").value = `RE: Application for ${role} role`;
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
  triggerAutoSave();
  if (typeof modal !== "undefined" && modal) modal.classList.remove("active");
  showCoverLetterEditor(true);
  return true;
}

// Debounced Cloud Sync Trigger
function triggerAutoSave() {
  if (autoSaveTimeout) clearTimeout(autoSaveTimeout);
  autoSaveTimeout = setTimeout(async () => {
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
      customRoleSummary: PREDEFINED_SUMMARIES["custom_role"] || ""
    };
    
    userProfile.coverLetter = coverLetterData;
    const res = await saveProfile(userProfile);
    if (res.ok) {
      addLog('[SYS_SYNC] Real-time cover letter cloud sync completed.', 'info');
    }
  }, 1200);
}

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
  
  if (cl.customRoleSummary) {
    PREDEFINED_SUMMARIES["custom_role"] = cl.customRoleSummary;
  }
  
  updateVal('summary-select', cl.summarySelect);
  
  if (cl.richText && richPreview !== focused) {
      richPreview.innerHTML = (window.DOMPurify ? DOMPurify.sanitize(cl.richText) : cl.richText);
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
  return String(str)
    .replace(/[\u2600-\u27BF]|[\u{1F300}-\u{1FAFF}]/gu, "")
    .replace(/\\/g, "\\textbackslash{}")
    .replace(/([&%$#_{}])/g, "\\$1")
    .replace(/\^/g, "\\textasciicircum{}")
    .replace(/~/g, "\\textasciitilde{}")
    .replace(/</g, "\\textless{}")
    .replace(/>/g, "\\textgreater{}")
    .replace(/\n/g, " ");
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
  const role = document.getElementById('role-input')?.value.trim() || userProfile.targetRole || (userProfile.targetRoles ? userProfile.targetRoles.split(',')[0].trim() : '') || '';
  const templateId = document.getElementById('template-select')?.value || '01';
  const today = new Date().toLocaleDateString('en-US', { day: 'numeric', month: 'long', year: 'numeric' });

  const summaryKey = document.getElementById('summary-select')?.value || '';
  // Prioritize user's own authentic professional summary, unless they specifically chose a predefined template pitch
  const profileSummary = userProfile.summary || '';
  const summaryBody = [profileSummary, summaryKey !== 'custom_role' ? PREDEFINED_SUMMARIES[summaryKey] : '']
    .filter(Boolean).join(' ');

  // Extract candidate profile details with clean fallbacks
  const candName = userProfile.fullName || '';
  const candEmail = userProfile.email || '';
  const candPhone = userProfile.phone || '';
  const candLinkedin = userProfile.linkedin || '';
  const candPortfolio = userProfile.portfolio || userProfile.github || '';

  // Tailor bodyParagraph2 using user's real skills if available
  let skillsMention = '';
  if (userProfile.skills) {
    const skillList = typeof userProfile.skills === 'string' ? userProfile.skills.split(',').map(s => s.trim()).filter(Boolean) : (Array.isArray(userProfile.skills) ? userProfile.skills : []);
    if (skillList.length > 0) {
      skillsMention = skillList.slice(0, 5).join(', ');
    }
  }

  return {
    templateId,
    fullName: candName,
    email: candEmail,
    phone: candPhone,
    linkedinUrl: candLinkedin,
    portfolioUrl: candPortfolio,
    date: today,
    recipientName: document.getElementById('recipient-name')?.value.trim() || 'Hiring Team',
    recipientTitle: document.getElementById('recipient-title')?.value.trim() || 'Hiring Manager',
    companyName: company,
    companyAddress: document.getElementById('recipient-address')?.value.trim() || '',
    subjectLine: document.getElementById('opt-subject')?.checked ? (document.getElementById('subject-input')?.value.trim() || `RE: Application for ${role || 'the open role'}`) : '',
    salutation: `Dear ${document.getElementById('recipient-name')?.value.trim() || 'Hiring Team'},`,
    openingParagraph: `I am writing to apply for ${role ? 'the ' + role + ' position' : 'an open position'}${company ? ' at ' + company : ''}.`,
    bodyParagraph1: summaryBody,
    bodyParagraph2: skillsMention ? `My skills include ${skillsMention}.` : '',
    closingParagraph: 'Thank you for considering my application. I would welcome the opportunity to discuss the role with you.',
    signOff: 'Sincerely,',
    enclosureLine: document.getElementById('opt-enclosure')?.checked ? document.getElementById('enclosure-input')?.value.trim() : ''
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

// Role selection changes: updates summary preset and triggers instant preview
function handleCoverLetterRoleSelection() {
  const role = document.getElementById("role-input").value;
  if (!role) {
    updateLivePreview();
    return;
  }
  
  // Update subject line automatically
  document.getElementById('subject-input').value = `RE: Application for ${role} role`;
  
  // Look up library key
  let libKey = "sde";
  if (role === "SDE") libKey = "sde";
  else if (role === "Junior Developer") libKey = "junior_developer";
  else if (role === "Java/Python/C/C++ Developer") libKey = "java_python_c_cpp";
  else if (role === "Content Manager") libKey = "content_manager";
  else if (role === "Video Editor") libKey = "video_editor";
  else if (role === "Senior Developer") libKey = "senior_developer";
  else if (role === "Marketing Specialist") libKey = "marketing";
  else if (role === "Customer Care Executive") libKey = "customer_care";
  else if (role === "Business Executive") libKey = "business_executive";

  const expLevelEl = document.getElementById("cl-experience-level");
  const expLevel = expLevelEl ? expLevelEl.value.toLowerCase() : (userProfile.employmentStatus || "Fresher").toLowerCase();

  if (ROLE_SUMMARIES[libKey]) {
    const selected = ROLE_SUMMARIES[libKey][expLevel] || ROLE_SUMMARIES[libKey]["fresher"] || {};
    
    // Inject custom preset summary
    PREDEFINED_SUMMARIES["custom_role"] = selected.summary || "";
    document.getElementById('summary-select').innerHTML = `
      <option value="">-- Choose pre-defined summaries --</option>
      <option value="custom_role" selected>${role} Summary Preset</option>
      <option value="technical">Technical Focus (React, Node, Cloud architecture)</option>
      <option value="executive">Managerial & Executive Focus (Metrics, strategy, scaling)</option>
      <option value="narrative">Storyteller Hook (Self-taught journey, user-centric engineering)</option>
      <option value="pivot">Career Transition (Transferable skills, adaptability)</option>
    `;
    
    addLog(`[ROLE_SELECTION] Loaded summary preset for: ${role} (${expLevel})`, 'info');
  }

  updateLivePreview();
  triggerAutoSave();
}

function applyPredefinedSummary() {
  const val = document.getElementById('summary-select').value;
  if (val && PREDEFINED_SUMMARIES[val]) {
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
        <div style="font-size:11.5px; color:#475569;">${data.email} · ${data.phone}</div>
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
        <div style="font-size:11.5px; color:#64748B;">${data.email} · ${data.phone}</div>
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
      <span style="font-size:12px; color:#475569;">${data.email} | ${data.phone}</span><br>
      ${data.linkedinUrl ? `<span style="font-size:11px; color:#64748b;">${data.linkedinUrl}</span><br>` : ''}
      ${data.portfolioUrl ? `<span style="font-size:11px; color:#64748b;">${data.portfolioUrl}</span>` : ''}
    </div>`;
  }

  const subjectAccent = id === '02' || id === '08' ? '#5B4BFF' : (id === '10' ? '#0D8A3B' : '#0A2540');
  const compact = id === '07' ? 'line-height:1.52; font-size:12.5px;' : 'line-height:1.65; font-size:13px;';

  return `
    <div style="${fontStyle} ${compact} color:#1a1a1a;">
      ${headerHtml}
      <div style="margin-bottom:12px; font-size:12px; color:#475569;">${data.date}</div>
      <div style="margin-bottom:16px; font-size:12.5px; color:#1e293b;">
        <strong>${data.recipientName}</strong><br>
        ${data.recipientTitle}<br>
        <strong>${data.companyName}</strong><br>
        ${data.companyAddress}
      </div>
      ${data.subjectLine ? `
        <div style="margin-bottom:14px; font-weight:700; font-size:12.5px; letter-spacing:0.02em; color:#0A2540; border-left:3px solid ${subjectAccent}; padding-left:9px;">
          Subject: ${data.subjectLine}
        </div>` : ''}
      <div style="margin-bottom:12px; font-weight:600; color:#1e293b;">${data.salutation}</div>
      <p style="margin-bottom:12px; color:#334155; text-align:justify;">${data.openingParagraph}</p>
      <p style="margin-bottom:12px; color:#334155; text-align:justify;">${data.bodyParagraph1}</p>
      <p style="margin-bottom:12px; color:#334155; text-align:justify;">${data.bodyParagraph2}</p>
      <p style="margin-bottom:12px; color:#334155; text-align:justify;">${data.closingParagraph}</p>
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
  richPreview.innerHTML = (window.DOMPurify ? DOMPurify.sanitize(html) : html);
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
  current = Math.max(0.4, Math.min(1.8, Math.round((current + delta) * 20) / 20));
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
  return Math.min(1, Math.max(.25, width / sheet.offsetWidth));
}

function applyZoom(scale, container, sheet) {
  sheet.style.transformOrigin = 'top center';
  sheet.style.transform = `scale(${scale})`;
  sheet.style.margin = '0 auto';
  const scaledExtra = (1123 * (scale - 1));
  sheet.style.marginBottom = scaledExtra > 0 ? `${scaledExtra + 30}px` : '20px';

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
  
  let html = '';
  checks.forEach(c => {
    html += `<li style="color:var(--alert)"> ${c}</li>`;
  });
  
  if (missingKeywords.length > 0) {
    html += `<li style="color:#5F7089"> Incorporate keywords from job requirements: <strong>${missingKeywords.slice(0, 5).join(', ')}</strong></li>`;
  } else {
    html += `<li style="color:var(--success)"> Matches all target requirements!</li>`;
  }
  
  document.getElementById('ats-suggestions').innerHTML = html;
}
