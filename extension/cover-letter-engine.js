import "./cover-letter-content.js";

// extension/cover-letter-engine.js
// Client-side Cover Letter Engine: Templates, Generator, LaTeX compiler & ATS-optimized Tailoring
// Standalone, zero-dependency module exporting to window.CoverLetterEngine (and module.exports if Node)

(function(root) {
  'use strict';

  // ── 1. Role Summaries & Pitches Library ────────────────────────────────────
  function escapeLatex(str) {
    if (!str) return '';
    const escapeMap = {
      '\\': '\\textbackslash{}',
      '^': '\\textasciicircum{}',
      '~': '\\textasciitilde{}',
      '<': '\\textless{}',
      '>': '\\textgreater{}',
      '\n': ' '
    };
    return String(str)
      .replace(/[\x00-\x08\x0b-\x1f\x7f]/g, '')
      .replace(/[\u2600-\u27BF]|[\u{1F300}-\u{1FAFF}]/gu, '')
      .replace(/[\\&%$#_{}~^<>\n]/g, char => escapeMap[char] ?? ('\\' + char));
  }

  const TEMPLATE_METADATA = [
    { id: "01", name: "Classic Professional", font: "Palatino / Serif", layout: "Single Column Right-Aligned Header", bestFor: "ATS-heavy formal corporate applications" },
    { id: "02", name: "Minimal Modern", font: "Helvetica / Sans-Serif", layout: "Clean Divider Accent Line", bestFor: "Tech companies, design-forward teams" },
    { id: "03", name: "Narrative Centered", font: "Charter / Serif", layout: "Centered Header with Half-Rule", bestFor: "Storytelling, career changers, creative roles" },
    { id: "04", name: "Executive Bold", font: "Times / Serif", layout: "Header with Right-Aligned Profile Tag", bestFor: "Leadership, managerial, senior positions" },
    { id: "05", name: "Technical Terminal", font: "Courier / Monospace", layout: "Developer Console / Code Styled", bestFor: "Backend, DevOps, Systems engineering" },
    { id: "06", name: "Bold Impact", font: "Helvetica / Sans-Serif", layout: "Heavy Top Rule & Bold Contact Bar", bestFor: "Consulting, fast-paced sales, agency roles" },
    { id: "07", name: "Academic Formal", font: "Times / Serif", layout: "Centered Header, Compact Spacing", bestFor: "Research, academic, non-profit institutions" },
    { id: "08", name: "Startup Clean", font: "Helvetica / Sans-Serif", layout: "Subtle Gray Divider, Modern Typography", bestFor: "Y-Combinator / VC-backed early-stage startups" },
    { id: "09", name: "Career Transition", font: "Palatino / Serif", layout: "Full Width Divider, Centered Title", bestFor: "Industry switchers, pivoting professionals" },
    { id: "10", name: "Executive Referral", font: "Times / Serif", layout: "Classic Right Header with Salutation Highlight", bestFor: "Warm intros, networking referrals" }
  ];

  // ── 4. LaTeX Template Formatters (10 Complete Templates) ──────────────────
  const TEMPLATES = {
    "01": function(d) {
      return `\\documentclass[a4paper,11pt]{article}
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

\\end{document}`;
    },

    "02": function(d) {
      return `\\documentclass[a4paper,10pt]{article}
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

\\end{document}`;
    },

    "03": function(d) {
      return `\\documentclass[a4paper,11pt]{article}
\\usepackage[a4paper,margin=1.0in]{geometry}
\\usepackage[T1]{fontenc}
\\usepackage{charter}
\\usepackage{hyperref}
\\setlength{\\parindent}{0pt}
\\setlength{\\parskip}{1em}
\\hypersetup{colorlinks=true, urlcolor=black}

\\begin{document}

\\begin{center}
  {\\Huge \\textbf{${escapeLatex(d.fullName)}}}\\\\[4pt]
  {\\small ${escapeLatex(d.email)} \\,|\\, ${escapeLatex(d.phone)} \\,|\\, ${escapeLatex(d.linkedinUrl)} \\,|\\, ${escapeLatex(d.portfolioUrl)}}\\\\
  \\rule{0.5\\textwidth}{0.4pt}
\\end{center}

\\vspace{1em}
${escapeLatex(d.date)}

\\vspace{1em}
${escapeLatex(d.recipientName)}\\\\
${escapeLatex(d.recipientTitle)}\\\\
${escapeLatex(d.companyName)}\\\\
${escapeLatex(d.companyAddress)}

\\vspace{1.5em}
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

\\end{document}`;
    },

    "04": function(d) {
      return `\\documentclass[a4paper,11pt]{article}
\\usepackage[a4paper,margin=0.95in]{geometry}
\\usepackage[T1]{fontenc}
\\usepackage{times}
\\usepackage{hyperref}
\\setlength{\\parindent}{0pt}
\\setlength{\\parskip}{1.1em}
\\hypersetup{colorlinks=true, urlcolor=black}

\\begin{document}

\\textbf{${escapeLatex(d.fullName)}}\\\\
${escapeLatex(d.email)} \\,|\\, ${escapeLatex(d.phone)}\\\\
${escapeLatex(d.linkedinUrl)} \\,|\\, ${escapeLatex(d.portfolioUrl)}
\\hfill
\\textbf{EXECUTIVE PROFILE}
\\rule{\\textwidth}{0.8pt}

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

\\vspace{1.5em}
${escapeLatex(d.signOff)}\\\\[2em]
\\textbf{${escapeLatex(d.fullName)}}

\\vspace{2em}
${d.enclosureLine ? `Enclosures: ${escapeLatex(d.enclosureLine)}` : ''}

\\end{document}`;
    },

    "05": function(d) {
      return `\\documentclass[a4paper,10pt]{article}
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

\\end{document}`;
    },

    "06": function(d) {
      return `\\documentclass[a4paper,11pt]{article}
\\usepackage[a4paper,margin=0.9in]{geometry}
\\usepackage[T1]{fontenc}
\\usepackage{helvet}
\\renewcommand{\\familydefault}{\\sfdefault}
\\usepackage{hyperref}
\\usepackage{xcolor}
\\setlength{\\parindent}{0pt}
\\setlength{\\parskip}{1em}
\\hypersetup{colorlinks=true, urlcolor=black}

\\begin{document}

\\begin{flushleft}
  {\\Huge \\textbf{${escapeLatex(d.fullName)}}}\\\\[4pt]
  \\textbf{CONTACT:} ${escapeLatex(d.email)} \\,|\\, ${escapeLatex(d.phone)} \\,|\\, ${escapeLatex(d.linkedinUrl)} \\,|\\, ${escapeLatex(d.portfolioUrl)}
\\end{flushleft}
\\rule{\\textwidth}{1.5pt}

\\vspace{1em}
${escapeLatex(d.date)}

\\vspace{1em}
${escapeLatex(d.recipientName)}\\\\
${escapeLatex(d.recipientTitle)}\\\\
\\textbf{${escapeLatex(d.companyName)}}\\\\
${escapeLatex(d.companyAddress)}

\\vspace{1.5em}
${d.subjectLine ? `\\textbf{Subject: ${escapeLatex(d.subjectLine)}}` : ''}

\\vspace{1em}
${escapeLatex(d.salutation)}

${escapeLatex(d.openingParagraph)}

${escapeLatex(d.bodyParagraph1)}

${escapeLatex(d.bodyParagraph2)}

${escapeLatex(d.closingParagraph)}

\\vspace{2em}
${escapeLatex(d.signOff)}\\\\[2.5em]
\\textbf{${escapeLatex(d.fullName)}}

\\vspace{2em}
${d.enclosureLine ? `Enclosures: ${escapeLatex(d.enclosureLine)}` : ''}

\\end{document}`;
    },

    "07": function(d) {
      return `\\documentclass[a4paper,11pt]{article}
\\usepackage[a4paper,margin=1.0in]{geometry}
\\usepackage[T1]{fontenc}
\\usepackage{times}
\\usepackage{hyperref}
\\setlength{\\parindent}{0pt}
\\setlength{\\parskip}{1.1em}
\\hypersetup{colorlinks=true, urlcolor=black}

\\begin{document}

\\begin{center}
  \\textbf{${escapeLatex(d.fullName)}}\\\\
  ${escapeLatex(d.email)} \\,|\\, ${escapeLatex(d.phone)} \\,|\\, ${escapeLatex(d.linkedinUrl)} \\,|\\, ${escapeLatex(d.portfolioUrl)}\\\\
\\end{center}
\\vspace{1em}

${escapeLatex(d.date)}

\\vspace{1em}
${escapeLatex(d.recipientName)}\\\\
${escapeLatex(d.recipientTitle)}\\\\
${escapeLatex(d.companyName)}\\\\
${escapeLatex(d.companyAddress)}

\\vspace{1.5em}
${d.subjectLine ? `\\textbf{Subject: ${escapeLatex(d.subjectLine)}}` : ''}

\\vspace{1em}
${escapeLatex(d.salutation)}

${escapeLatex(d.openingParagraph)}

${escapeLatex(d.bodyParagraph1)}

${escapeLatex(d.bodyParagraph2)}

${escapeLatex(d.closingParagraph)}

\\vspace{2em}
${escapeLatex(d.signOff)}\\\\[2.5em]
\\textbf{${escapeLatex(d.fullName)}}

\\vspace{2em}
${d.enclosureLine ? `Enclosures: ${escapeLatex(d.enclosureLine)}` : ''}

\\end{document}`;
    },

    "08": function(d) {
      return `\\documentclass[a4paper,10pt]{article}
\\usepackage[a4paper,margin=0.85in]{geometry}
\\usepackage[T1]{fontenc}
\\usepackage{helvet}
\\renewcommand{\\familydefault}{\\sfdefault}
\\usepackage{hyperref}
\\usepackage{xcolor}
\\setlength{\\parindent}{0pt}
\\setlength{\\parskip}{0.8em}
\\hypersetup{colorlinks=true, urlcolor=gray}

\\begin{document}

\\begin{flushleft}
  {\\Huge \\textbf{${escapeLatex(d.fullName)}}}\\\\[3pt]
  {\\small ${escapeLatex(d.email)} \\,|\\, ${escapeLatex(d.phone)} \\,|\\, ${escapeLatex(d.linkedinUrl)} \\,|\\, ${escapeLatex(d.portfolioUrl)}}
\\end{flushleft}
\\textcolor{gray}{\\rule{\\textwidth}{1pt}}

\\vspace{1em}
${escapeLatex(d.date)}

\\vspace{0.5em}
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

\\end{document}`;
    },

    "09": function(d) {
      return `\\documentclass[a4paper,11pt]{article}
\\usepackage[a4paper,margin=1.0in]{geometry}
\\usepackage[T1]{fontenc}
\\usepackage{palatino}
\\usepackage{hyperref}
\\setlength{\\parindent}{0pt}
\\setlength{\\parskip}{1em}
\\hypersetup{colorlinks=true, urlcolor=black}

\\begin{document}

\\begin{center}
  \\textbf{\\Huge ${escapeLatex(d.fullName)}}\\\\
  ${escapeLatex(d.email)} \\,|\\, ${escapeLatex(d.phone)} \\,|\\, ${escapeLatex(d.linkedinUrl)} \\,|\\, ${escapeLatex(d.portfolioUrl)}
\\end{center}
\\rule{\\textwidth}{0.5pt}

\\vspace{1em}
${escapeLatex(d.date)}

\\vspace{1em}
${escapeLatex(d.recipientName)}\\\\
${escapeLatex(d.recipientTitle)}\\\\
\\textbf{${escapeLatex(d.companyName)}}\\\\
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

\\end{document}`;
    },

    "10": function(d) {
      return `\\documentclass[a4paper,11pt]{article}
\\usepackage[a4paper,margin=1.0in]{geometry}
\\usepackage[T1]{fontenc}
\\usepackage{times}
\\usepackage{hyperref}
\\setlength{\\parindent}{0pt}
\\setlength{\\parskip}{1em}
\\hypersetup{colorlinks=true, urlcolor=black}

\\begin{document}

\\begin{flushright}
  \\textbf{${escapeLatex(d.fullName)}}\\\\
  ${escapeLatex(d.email)} \\,|\\, ${escapeLatex(d.phone)} \\,|\\, ${escapeLatex(d.linkedinUrl)} \\,|\\, ${escapeLatex(d.portfolioUrl)}
\\end{flushright}
\\vspace{1em}

${escapeLatex(d.date)}

\\vspace{1em}
${escapeLatex(d.recipientName)}\\\\
${escapeLatex(d.recipientTitle)}\\\\
${escapeLatex(d.companyName)}\\\\
${escapeLatex(d.companyAddress)}

\\vspace{1.5em}
${d.subjectLine ? `\\textbf{Subject: ${escapeLatex(d.subjectLine)}}` : ''}

\\vspace{1em}
${escapeLatex(d.salutation)}

${escapeLatex(d.openingParagraph)}

${escapeLatex(d.bodyParagraph1)}

${escapeLatex(d.bodyParagraph2)}

${escapeLatex(d.closingParagraph)}

\\vspace{2em}
${escapeLatex(d.signOff)}\\\\[2.5em]
\\textbf{${escapeLatex(d.fullName)}}

\\vspace{2em}
${d.enclosureLine ? `Enclosures: ${escapeLatex(d.enclosureLine)}` : ''}

\\end{document}`;
    }
  };

  // ── 5. buildCoverLetterData Helper ─────────────────────────────────────────
  /**
   * Normalizes profile, recipient, and tailoring inputs into a complete cover letter model.
   * @param {Object} profile Candidate profile object
   * @param {Object} options Parameters: companyName, role, recipientName, recipientTitle, recipientAddress, subjectLine, pitchType, jdKeywords, date, enclosureLine
   * @returns {Object} Full data structure ready for rendering or LaTeX compilation
   */
  function buildCoverLetterData(profile = {}, options = {}) {
    const letter = root.JXA_CoverLetterContent.create(profile, options);
    return {
      ...letter,
      templateId: String(options.templateId || options.template || '01'),
      date: options.date || new Date().toLocaleDateString('en-US', { day: 'numeric', month: 'long', year: 'numeric' }),
      enclosureLine: options.enclosureLine || ''
    };
  }

  // ── 6. generateCoverLetter (Plain Text & Structured) ──────────────────────
  /**
   * Generates a clean plain text cover letter.
   * @param {Object} profile 
   * @param {Object} options 
   * @returns {string} Plain text letter
   */
  function generateCoverLetter(profile, options = {}) {
    if (options.verifiedOnly && (!(profile.fullName || profile.firstName || profile.lastName) || !options.role || !options.companyName)) {
      throw new Error('A saved name, job title and company are required.');
    }
    const d = buildCoverLetterData(profile, options);
    const lines = [];

    lines.push(d.fullName);
    if (d.email || d.phone) lines.push([d.email, d.phone].filter(Boolean).join(' | '));
    if (d.linkedinUrl) lines.push(d.linkedinUrl);
    if (d.portfolioUrl) lines.push(d.portfolioUrl);
    lines.push('');
    lines.push(d.date);
    lines.push('');
    if (d.recipientName) lines.push(d.recipientName);
    if (d.recipientTitle) lines.push(d.recipientTitle);
    if (d.companyName) lines.push(d.companyName);
    if (d.companyAddress) lines.push(d.companyAddress);
    lines.push('');
    if (d.subjectLine) {
      lines.push(`Subject: ${d.subjectLine}`);
      lines.push('');
    }
    lines.push(d.salutation);
    lines.push('');
    lines.push(d.openingParagraph);
    lines.push('');
    lines.push(d.bodyParagraph1);
    lines.push('');
    lines.push(d.bodyParagraph2);
    lines.push('');
    lines.push(d.closingParagraph);
    lines.push('');
    lines.push(d.signOff);
    lines.push('');
    lines.push(d.fullName);
    if (d.enclosureLine) {
      lines.push('');
      lines.push(`Enclosures: ${d.enclosureLine}`);
    }

    return lines.join('\n');
  }

  // ── 7. compileLaTeX ────────────────────────────────────────────────────────
  /**
   * Compiles LaTeX source code from cover letter payload for Overleaf, TeX Live, or client export.
   * @param {Object} data Cover letter data payload (from buildCoverLetterData or custom)
   * @returns {string} Fully formatted LaTeX source
   */
  function compileLaTeX(data) {
    const tmplId = String(data.templateId || '01');
    const formatter = TEMPLATES[tmplId] || TEMPLATES['01'];
    return formatter(data);
  }

  // ── 8. renderRichHTML ──────────────────────────────────────────────────────
  /**
   * Renders high-fidelity HTML for live browser previews in popup or sidepanel.
   * @param {Object} data 
   * @returns {string} HTML string
   */
  function renderRichHTML(data) {
    let fontStyle = "font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;";
    if (['01', '03', '04', '07', '09', '10'].includes(data.templateId)) {
      fontStyle = "font-family: Georgia, 'Times New Roman', serif;";
    } else if (data.templateId === '05') {
      fontStyle = "font-family: 'JetBrains Mono', Courier, monospace;";
    }

    return `
      <div class="cl-rich-preview" style="${fontStyle} line-height: 1.65; color: #1a1a1a; padding: 24px; background: #ffffff; border-radius: 6px;">
        <div style="text-align: right; margin-bottom: 20px; border-bottom: 1.5px solid #e2e8f0; padding-bottom: 12px;">
          <strong style="font-size: 16px; letter-spacing: 0.02em; color: #0f172a;">${escapeHTML(data.fullName)}</strong><br>
          <span style="font-size: 12px; color: #475569;">${escapeHTML(data.email)} | ${escapeHTML(data.phone)}</span><br>
          ${data.linkedinUrl ? `<span style="font-size: 11px; color: #64748b;">${escapeHTML(data.linkedinUrl)}</span><br>` : ''}
          ${data.portfolioUrl ? `<span style="font-size: 11px; color: #64748b;">${escapeHTML(data.portfolioUrl)}</span>` : ''}
        </div>

        <div style="margin-bottom: 14px; font-size: 12.5px; color: #475569;">
          ${escapeHTML(data.date)}
        </div>

        <div style="margin-bottom: 18px; font-size: 13px; color: #1e293b;">
          ${data.recipientName ? `<strong>${escapeHTML(data.recipientName)}</strong><br>` : ''}
          ${data.recipientTitle ? escapeHTML(data.recipientTitle) + '<br>' : ''}
          <strong>${escapeHTML(data.companyName)}</strong><br>
          ${escapeHTML(data.companyAddress)}
        </div>

        ${data.subjectLine ? `
          <div style="margin-bottom: 16px; font-weight: 700; font-size: 13px; text-transform: uppercase; letter-spacing: 0.04em; color: #0f172a; border-left: 3px solid #00f3ff; padding-left: 8px;">
            Subject: ${escapeHTML(data.subjectLine)}
          </div>
        ` : ''}

        <div style="margin-bottom: 14px; font-weight: 600; color: #1e293b;">
          ${escapeHTML(data.salutation)}
        </div>

        <p style="margin-bottom: 14px; font-size: 13px; line-height: 1.65; color: #334155; text-align: justify;">${escapeHTML(data.openingParagraph)}</p>
        <p style="margin-bottom: 14px; font-size: 13px; line-height: 1.65; color: #334155; text-align: justify;">${escapeHTML(data.bodyParagraph1)}</p>
        <p style="margin-bottom: 14px; font-size: 13px; line-height: 1.65; color: #334155; text-align: justify;">${escapeHTML(data.bodyParagraph2)}</p>
        <p style="margin-bottom: 14px; font-size: 13px; line-height: 1.65; color: #334155; text-align: justify;">${escapeHTML(data.closingParagraph)}</p>

        <div style="margin-top: 22px; margin-bottom: 20px; font-size: 13px; color: #1e293b;">
          ${escapeHTML(data.signOff)}<br><br>
          <strong style="font-size: 14px; color: #0f172a;">${escapeHTML(data.fullName)}</strong>
        </div>

        ${data.enclosureLine ? `
          <div style="font-size: 11px; color: #64748b; border-top: 1px dashed #cbd5e1; padding-top: 8px; margin-top: 16px;">
            Enclosures: ${escapeHTML(data.enclosureLine)}
          </div>
        ` : ''}
      </div>
    `;
  }

  function escapeHTML(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // ── 9. Module Export ──────────────────────────────────────────────────────
  const CoverLetterEngine = {
    buildCoverLetterData,
    generateCoverLetter,
    compileLaTeX,
    renderRichHTML,
    escapeLatex,
    escapeHTML,
    TEMPLATES,
    TEMPLATE_METADATA
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = CoverLetterEngine;
    module.exports.default = CoverLetterEngine;
    module.exports.CoverLetterEngine = CoverLetterEngine;
  }
  if (typeof root !== 'undefined') {
    root.CoverLetterEngine = CoverLetterEngine;
  }

})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));

const _exportedCoverLetterEngine = (typeof window !== 'undefined' && window.CoverLetterEngine) || (typeof globalThis !== 'undefined' && globalThis.CoverLetterEngine) || (typeof global !== 'undefined' && global.CoverLetterEngine);
export default _exportedCoverLetterEngine;
export { _exportedCoverLetterEngine as CoverLetterEngine };

if (typeof module !== 'undefined' && module.exports) {
  Object.assign(module.exports, _exportedCoverLetterEngine);
}
