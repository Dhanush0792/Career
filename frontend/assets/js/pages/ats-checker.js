// Configure pdf.js worker
if (window.pdfjsLib) {
  window.pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('assets/vendor/pdfjs-3.11.174/pdf.worker.min.js', location.href).href;
}

// 100% Free Public Access: Show Claude public header when logged out, workspace sidebar when signed in
(function initToolNav() {
  const navEl = document.getElementById('main-nav');
  const pubHd = document.getElementById('pub-hd');
  const pubFt = document.getElementById('pub-ft');
  if (localStorage.getItem('jxa_token')) {
    if (pubHd) pubHd.style.display = 'none';
    if (pubFt) pubFt.style.display = 'none';
    renderNav(navEl, 'ats-checker.html');
  } else {
    document.body.classList.remove('jxa-workspace');
    if (navEl) navEl.style.display = 'none';
    if (pubHd) pubHd.style.display = 'block';
    if (pubFt) pubFt.style.display = 'block';
  }
})();

const runBtn = document.getElementById('run-check-btn');
const resultsPanel = document.getElementById('results-panel');
const placeholderPanel = document.getElementById('results-placeholder');
async function readAtsDocument(fileName, bytes, options) {
  const controller = new AbortController();
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const error = new Error('Reading the document took too long. Paste its text or try a simpler PDF or DOCX.');
      reject(error);
      controller.abort(error);
    }, 20000);
  });
  try {
    return await Promise.race([
      JXA_LayoutNormalizer.extractDocumentBytes(fileName, bytes, { ...options, signal: controller.signal }),
      deadline
    ]);
  } finally {
    clearTimeout(timer);
  }
}
// File Upload elements
const resumeDropzone = document.getElementById('resume-dropzone');
const resumeFileInput = document.getElementById('resume-file-input');
const filePill = document.getElementById('file-pill');
const fileNameText = document.getElementById('file-name-text');
const fileRemoveBtn = document.getElementById('file-remove-btn');
const statusDot = document.getElementById('status-dot');
const statusText = document.getElementById('status-text');

// Job description upload
const jdDropzone = document.getElementById('jd-dropzone');
const jdFileInput = document.getElementById('jd-file-input');
const jdFilePill = document.getElementById('jd-file-pill');
const jdFileNameText = document.getElementById('jd-file-name-text');
const jdFileRemoveBtn = document.getElementById('jd-file-remove-btn');
const jdExtractedPreview = document.getElementById('jd-extracted-preview');
const jdRoleDetectedBadge = document.getElementById('jd-role-detected-badge');
const jdSkillsPreviewTags = document.getElementById('jd-skills-preview-tags');

function setInputError(field, message = '', focus = false) {
  const feedback = document.getElementById(field + '-error');
  feedback.textContent = message;
  feedback.hidden = !message;
  const control = document.getElementById({ jd: 'jd-input', resume: 'resume-text' }[field] || 'run-check-btn');
  if (field !== 'analysis') control.setAttribute('aria-invalid', String(Boolean(message)));
  if (focus) control.focus();
}

function clearResults() {
  resultsPanel.style.display = 'none';
  placeholderPanel?.style.removeProperty('display');
  lastParsedResumePayload = null;
  setInputError('analysis');
}

let jdUploadVersion = 0;
let roleOverride = false;
function onJdTextInput() {
  jdUploadVersion++;
  jdFileInput.value = '';
  jdFilePill.style.display = 'none';
  jdDropzone.style.removeProperty('display');
  setInputError('jd');
  autoExtractJdDebounced();
}

if (jdDropzone && jdFileInput) {
  jdDropzone.addEventListener('click', () => jdFileInput.click());
  jdFileInput.addEventListener('change', (e) => handleJdFile(e.target.files[0]));
  jdDropzone.addEventListener('dragover', (e) => { e.preventDefault(); jdDropzone.style.borderColor = '#635BFF'; });
  jdDropzone.addEventListener('dragleave', () => { jdDropzone.style.borderColor = 'var(--glass-border)'; });
  jdDropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    jdDropzone.style.borderColor = 'var(--glass-border)';
    if (e.dataTransfer.files.length > 0) handleJdFile(e.dataTransfer.files[0]);
  });
}

if (jdFileRemoveBtn) {
  jdFileRemoveBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    jdFileInput.value = '';
    jdFilePill.style.display = 'none';
    jdDropzone.style.display = 'flex';
    document.getElementById('jd-input').value = '';
    if (jdExtractedPreview) jdExtractedPreview.style.display = 'none';
    onJdTextInput();
  });
}

async function handleJdFile(file) {
  if (!file || runBtn.disabled) return;
  const request = ++jdUploadVersion;
  setInputError('jd');
  try {
    if (file.size > JXA_LayoutNormalizer.MAX_FILE_BYTES) throw new Error('Choose a document smaller than 10 MB.');
    const { text } = await readAtsDocument(file.name, await file.arrayBuffer(), {
      pdf: window.pdfjsLib, docx: window.mammoth
    });
    if (request !== jdUploadVersion) return;
    clearResults();
    document.getElementById('jd-input').value = text;
    jdFileNameText.textContent = `${file.name} (${Math.round(file.size / 1024)} KB)`;
    jdFilePill.style.display = 'flex';
    jdDropzone.style.display = 'none';
    extractJdDetails(text);
  } catch (error) {
    if (request === jdUploadVersion) {
      jdFileInput.value = '';
      setInputError('jd', error.message);
    }
  }
}

let jdDebounceTimer;
function autoExtractJdDebounced() {
  clearTimeout(jdDebounceTimer);
  clearResults();
  jdExtractedPreview.style.display = 'none';
  jdDebounceTimer = setTimeout(() => {
    const text = document.getElementById('jd-input').value;
    if (text.trim().length > 40) extractJdDetails(text);
  }, 600);
}

function extractJdDetails(explicitText) {
  const text = explicitText || document.getElementById('jd-input').value;
  if (!text || text.trim().length < 20) {
    setInputError('jd', 'Enter a job description or upload a file.');
    return;
  }

  const validation = validateJobDescription(text);
  const parsedJd = JXA_JdParser.parseJobDescription(text);
  const compStr = parsedJd.companyName ? ` · ${parsedJd.companyName}` : '';
  const expStr = parsedJd.minExperienceYears === null ? '' :
    ` · ${parsedJd.minExperienceYears}${parsedJd.maxExperienceYears === null ? '+' : '–' + parsedJd.maxExperienceYears} years`;

  if (jdExtractedPreview && jdRoleDetectedBadge && jdSkillsPreviewTags) {
    if (!validation.valid) {
      jdRoleDetectedBadge.textContent = 'Invalid Job Description';
      jdRoleDetectedBadge.style.color = '#DC2626';
      jdExtractedPreview.style.background = '#FEF2F2';
      jdExtractedPreview.style.borderColor = '#FECACA';
      jdSkillsPreviewTags.textContent = validation.reason || 'Enter a job listing or role requirements.';
      jdExtractedPreview.style.display = 'block';
      return;
    }
    jdExtractedPreview.style.background = '';
    jdExtractedPreview.style.borderColor = '';
    jdRoleDetectedBadge.style.color = '';
    jdRoleDetectedBadge.textContent = `${parsedJd.jobTitle || "Job title not identified"}${compStr}${expStr}`;
    const skillsToShow = [...new Set([...parsedJd.requiredSkills, ...parsedJd.preferredSkills])];
    if (skillsToShow.length > 0) {
      jdSkillsPreviewTags.replaceChildren(...skillsToShow.slice(0, 12).map(skill => {
        const tag = document.createElement('span');
        tag.className = 'kw-tag match';
        tag.textContent = skill;
        return tag;
      }));
    } else {
      jdSkillsPreviewTags.innerHTML = '<span style="color:#5F7089; font-size:11px;">No cataloged skills identified in the qualifications.</span>';
    }
    jdExtractedPreview.style.display = 'block';
  }
}

// Check Login State and Update Signup Badge
(() => {
  const token = localStorage.getItem('jxa_token');
  const userEmail = localStorage.getItem('jxa_user_email');
  const badgeText = document.getElementById('signup-badge-text');
  if ((token || userEmail) && badgeText) {
    badgeText.textContent = 'Signed in';
  }
})();

let uploadedFileData = null;
let uploadedFileName = "";
let isDocx = false;
const resumeText = document.getElementById('resume-text');
let resumeUploadVersion = 0;
resumeText.addEventListener('input', () => {
  resumeUploadVersion++;
  uploadedFileData = null;
  uploadedFileName = '';
  resumeFileInput.value = '';
  filePill.style.display = 'none';
  resumeDropzone.style.removeProperty('display');
  setInputError('resume');
  clearResults();
  updateStatus('');
});
document.getElementById('select-role').addEventListener('change', event => {
  roleOverride = event.target.value !== 'default';
  clearResults();
});
let lastParsedResumePayload = null;

// Handle drag and drop
resumeDropzone.addEventListener('click', () => resumeFileInput.click());
resumeFileInput.addEventListener('change', (e) => handleResumeFile(e.target.files[0]));
resumeDropzone.addEventListener('dragover', (e) => { e.preventDefault(); resumeDropzone.style.borderColor = '#635BFF'; });
resumeDropzone.addEventListener('dragleave', () => { resumeDropzone.style.borderColor = 'var(--glass-border)'; });
resumeDropzone.addEventListener('drop', (e) => {
  e.preventDefault();
  resumeDropzone.style.borderColor = 'var(--glass-border)';
  if (e.dataTransfer.files.length > 0) handleResumeFile(e.dataTransfer.files[0]);
});

fileRemoveBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  resumeUploadVersion++;
  setInputError("resume");
  uploadedFileData = null;
  uploadedFileName = "";
  lastParsedResumePayload = null;
  resultsPanel.style.display = 'none';
  if (placeholderPanel) placeholderPanel.style.removeProperty('display');
  resumeFileInput.value = "";
  filePill.style.display = 'none';
  resumeDropzone.style.display = 'flex';
  updateStatus("File removed. Ready for upload.", "idle");
});

async function handleResumeFile(file) {
  if (!file || runBtn.disabled) return;
  const request = ++resumeUploadVersion;
  setInputError('resume');
  try {
    if (!/\.(pdf|docx)$/i.test(file.name)) throw new Error('Choose a PDF or DOCX resume.');
    if (file.size > JXA_LayoutNormalizer.MAX_FILE_BYTES) throw new Error('Choose a resume smaller than 10 MB.');
    const bytes = await file.arrayBuffer();
    const check = JXA_LayoutNormalizer.validateUploadedFileBytes(file.name, bytes);
    if (!check.ok) throw new Error(check.error);
    if (request !== resumeUploadVersion) return;
    resumeText.value = "";
    uploadedFileData = bytes;
    uploadedFileName = file.name;
    isDocx = check.format === 'docx';
    lastParsedResumePayload = null;
    fileNameText.textContent = `${file.name} (${Math.round(file.size / 1024)} KB)`;
    filePill.style.display = 'flex';
    resumeDropzone.style.display = 'none';
    resultsPanel.style.display = 'none';
    if (placeholderPanel) placeholderPanel.style.removeProperty('display');
    updateStatus(`Ready: ${file.name}`, "idle");
  } catch (error) {
    if (request === resumeUploadVersion) {
      resumeFileInput.value = '';
      setInputError('resume', error.message);
    }
  }
}

function updateStatus(text, mode = "idle") {
  if (statusText) statusText.textContent = text;
  if (statusDot) {
    if (mode === "working") {
      statusDot.classList.add("working");
    } else {
      statusDot.classList.remove("working");
    }
  }
}

async function parsePdfTextAndLayout(arrayBuffer) {
  let imageCount = 0;
  const multiWordBlocks = [];
  const extracted = await readAtsDocument(uploadedFileName, arrayBuffer, {
    pdf: window.pdfjsLib,
    async inspectPdfPage(page, textContent, i) {
    const { width: pageWidth } = page.getViewport({ scale: 1.0 });

    textContent.items.forEach(item => {
      const text = (item.str || "").trim();
      if (text) {
        const x = item.transform ? item.transform[4] : 0;
        const y = item.transform ? item.transform[5] : 0;
        const ratio = x / pageWidth;
        
        // Track genuine paragraph blocks (ignoring right-aligned dates, CGPAs, percentages, locations)
        const isMetaToken = /(\b(?:19|20)\d{2}\b|\bpresent\b|\bcurrent\b|\bcgpa\b|\bgpa\b|%)/i.test(text);
        if (text.split(/\s+/).length >= 5 && !isMetaToken) {
          multiWordBlocks.push({ xRatio: ratio, y, page: i });
        }
      }
    });

    const opList = await page.getOperatorList();
    for (let j = 0; j < opList.fnArray.length; j++) {
      const op = opList.fnArray[j];
      if (op === pdfjsLib.OPS.paintImageXObject || 
          op === pdfjsLib.OPS.paintInlineImageXObject || 
          op === pdfjsLib.OPS.paintImageMaskXObject) {
        imageCount++;
      }
    }
    }
  });

  // Real multi-column detection: requires multiple multi-word paragraph blocks
  // positioned side-by-side on the same Y-axis band on the same page
  let parallelColumnPairs = 0;
  for (let a = 0; a < multiWordBlocks.length; a++) {
    const b1 = multiWordBlocks[a];
    if (b1.xRatio < 0.40) {
      for (let b = 0; b < multiWordBlocks.length; b++) {
        const b2 = multiWordBlocks[b];
        if (b1.page === b2.page && b2.xRatio > 0.50 && Math.abs(b1.y - b2.y) < 14) {
          parallelColumnPairs++;
          break;
        }
      }
    }
  }
  const hasColumns = parallelColumnPairs >= 5;

  return {
    text: extracted.text,
    links: extracted.links,
    isScanned: false,
    hasColumns,
    imageCount
  };
}

function renderAssessment(result, jd) {
  const node = (tag, content) => {
    const element = document.createElement(tag);
    if (content) element.textContent = content;
    return element;
  };
  const mount = (id, ...children) => document.getElementById(id).replaceChildren(...children);
  const list = values => {
    const ul = node('ul');
    ul.className = 'ats-evidence-list';
    ul.append(...values.map(value => node('li', value)));
    return ul;
  };
  const showStatus = { exact: 'Matched', equivalent: 'Equivalent', partial: 'Partial evidence', missing: 'Missing evidence', unconfirmed: 'Unconfirmed' };
  const name = row => row.skill && row.status !== 'missing' ? `${row.label} · ${row.skill}` : row.label;
  const score = result.score;
  document.getElementById('score-number').textContent = score === null ? '—' : `${score}%`;
  document.getElementById('ats-score-arc').style.strokeDashoffset = String(100 - (score || 0));
  document.getElementById('score-detail').textContent = `Assessed criteria account for ${result.coverage}% of the default weighting. Applicant evidence may be incomplete.`;
  const eligibility = [...result.experience.filter(row => row.strength !== 'preferred'), ...result.education, ...result.other].filter(row => !['exact', 'equivalent'].includes(row.status));
  const job = [node('p', `Listing title · ${result.originalTitle || 'Unidentified'}`),
    node('p', `Assessment role · ${result.normalizedRole || 'Unmapped'}${result.titleOverride ? ' (selected)' : ''}`)];
  if (jd.employmentType || jd.location || jd.workArrangement !== 'unspecified') {
    job.push(node('p', [jd.employmentType, jd.location, jd.workArrangement === 'unspecified' ? '' : jd.workArrangement].filter(Boolean).join(' · ')));
  }
  if (eligibility.length) job.push(node('h3', 'Eligibility to verify'), list(eligibility.map(row => name(row))));
  for (const area of result.breakdown) {
    const detail = node('details');
    detail.id = `ats-detail-${area.id}`;
    const pct = area.percent === null ? 'No scorable evidence in listing' : `${Math.round(area.percent)}% · weight ${area.weight}`;
    detail.append(node('summary', `${area.label} · ${pct}`));
    if (area.rows.length) detail.append(list(area.rows.map(row => {
      const duration = row.months === undefined ? '' : ` · ${row.months} months supported by dated records`;
      const records = row.records?.length ? ` · ${row.records.map(item => [item.title, item.start, item.end].filter(Boolean).join(' ')).join('; ')}` : '';
      const evidence = row.evidence?.excerpt ? ` · “${row.evidence.excerpt}”` : '';
      return `${name(row)} · ${showStatus[row.status]}${duration}${records}${evidence}`;
    })));
    job.push(detail);
  }
  const unscored = result.unscoredClauses.filter(clause => !result.other.some(row => row.label === clause));
  if (unscored.length) {
    const detail = node('details');
    detail.append(node('summary', 'Qualifications for manual review'), list(unscored));
    job.push(detail);
  }
  if (result.transferables.length) {
    const detail = node('details');
    detail.append(node('summary', 'Other documented skills'), list(result.transferables.map(row => `${row.label} · “${row.evidence.excerpt}”`)));
    job.push(detail);
  }
  mount('ats-evidence', ...job);
  const { readiness } = result;
  mount('ats-document', node('p', `${readiness.score}% across checks with available evidence. Document check coverage ${readiness.coverage}%.`),
    list(readiness.checks.map(row => `${row.label} · ${row.value === null ? 'Unverified' : Math.round(row.value * 100) + '%'}`)),
    node('p', `Contribution statements identified · ${readiness.counts.experience.length} in experience and ${readiness.counts.projects.length} in projects. Metrics are optional.`));
  mount('detected-summary-text', node('p', result.summary || 'No distinct summary section was identified.'));
  mount('recommended-summary-text', ...(result.summaries.length ? result.summaries.map(item => node('p', item.text)) : [node('p', 'Add confirmed resume details to generate alternatives.')]));
  document.getElementById('summary-quality-score').textContent = result.summary ? 'Summary detected' : 'Summary unavailable';
  mount('summary-criteria-pills', ...result.summaryChecks.map(text => node('p', text)),
    node('p', 'Keep your existing summary or use an alternative after reviewing it.'));
  const scored = result.skillRows.filter(row => row.strength !== 'unspecified');
  mount('matched-tags', list(scored.filter(row => ['exact', 'equivalent'].includes(row.status)).map(row => `${name(row)} · ${row.strength}`)));
  mount('missing-tags', list(scored.filter(row => !['exact', 'equivalent'].includes(row.status)).map(row => `${row.label} · ${row.strength} · ${showStatus[row.status]}`)));
  mount('suggestions-list', ...result.recommendations.map(item => {
    const entry = node('li');
    entry.append(node('strong', `${item.severity} · ${item.issue}`), node('p', item.evidence), node('p', item.action));
    if (item.severity === 'Resume writing') {
      const review = node('button', 'Open resume review draft');
      review.type = 'button';
      review.className = 'btn btn-outline';
      review.addEventListener('click', transferToResumeBuilder);
      entry.append(review);
    } else {
      const review = node('button', 'Review qualification evidence');
      review.type = 'button';
      review.className = 'ats-evidence-button';
      review.addEventListener('click', () => {
        const area = result.breakdown.find(area => area.rows.some(row => row.label === item.issue));
        const target = area && document.getElementById(`ats-detail-${area.id}`);
        if (!target) return;
        target.open = true;
        target.querySelector('summary')?.focus();
        target.scrollIntoView({ block: 'center' });
      });
      entry.append(review);
    }
    return entry;
  }));
}

runBtn.addEventListener('click', async () => {
  clearTimeout(jdDebounceTimer);
  const jdText = document.getElementById('jd-input').value.trim();
  const roleSelect = document.getElementById('select-role');
  
  const pastedResume = resumeText.value.trim();
  setInputError('resume');
  setInputError('jd');
  setInputError('analysis');
  updateStatus('');
  if (!uploadedFileData && !pastedResume) {
    clearResults();
    setInputError('resume', 'Paste your resume or upload a PDF or DOCX.', true);
    return;
  }
  if (!jdText) {
    clearResults();
    setInputError('jd', 'Paste the job description or upload a file.', true);
    return;
  }
  try {
    const validation = validateJobDescription(jdText);
    if (!validation.valid) {
      clearResults();
      setInputError('jd', validation.reason || 'Enter a job description with responsibilities and requirements.', true);
      return;
    }
    if (roleSelect.value === 'default') extractJdDetails(jdText);
  } catch (error) {
    setInputError('analysis', 'Analysis could not start. Reload the page and try again.');
    console.error(error);
    return;
  }

  runBtn.disabled = true;
  const inputs = document.querySelectorAll('.ats-input-card :is(button, textarea, select, input)');
  inputs.forEach(input => { input.disabled = true; });
  runBtn.innerHTML = `
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" class="status-dot-pulse working"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg>
    <span>Analyzing Document...</span>
  `;
  if (placeholderPanel) placeholderPanel.style.display = 'none';
  resultsPanel.style.display = 'none';
  
  updateStatus('Reading your resume…', 'working');

  // Give the browser a chance to paint the busy state before parsing pasted text.
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  try {
    let extractedText = "";
    let fileType = 'pdf';
    let layoutData = {};

    if (pastedResume) {
      extractedText = pastedResume;
      fileType = 'txt';
    } else if (isDocx) {
      fileType = 'docx';
      const doc = await readAtsDocument(uploadedFileName, uploadedFileData, { docx: window.mammoth });
      extractedText = doc.text;
      layoutData = { links: doc.links };
    } else {
      fileType = 'pdf';
      const parsed = await parsePdfTextAndLayout(uploadedFileData);
      extractedText = parsed.text;
      layoutData = parsed;

    }

    updateStatus('Comparing qualifications with resume evidence…', 'working');
    const parsedResume = JXA_ResumeParser.parseResume(extractedText, { links: layoutData.links || [] });
    if (parsedResume.classification.docType !== 'resume') {
      clearResults();
      updateStatus('');
      setInputError('resume', 'This content could not be recognized as a resume. Include the full resume with section headings and details.');
      requestAnimationFrame(() => resumeText.focus());
      return;
    }
    const parsedJd = JXA_JdParser.parseJobDescription(jdText);
    const result = JXA_AtsAssessment.assess(parsedResume, parsedJd, {
      layout: layoutData, fileType, titleOverride: roleOverride ? roleSelect.selectedOptions[0]?.textContent.trim() : ''
    });
    renderAssessment(result, parsedJd);
    const satisfied = result.skillRows.filter(row => row.status === 'exact' || row.status === 'equivalent');
    const unmatched = result.skillRows.filter(row => row.status === 'missing' && row.strength === 'required');
    renderSideBySideVisualizer(jdText, extractedText,
      [...new Set(satisfied.map(row => row.skill || row.label))],
      [...new Set(unmatched.flatMap(row => row.options?.map(option => option.skill) || [row.label]))]);
    lastParsedResumePayload = parsedResume;
    const score = result.score;

    // Record scan in backend telemetry (rate-limited and non-blocking)
    try {
      const syncUrl = getSyncUrl();
      fetch(`${syncUrl}/api/telemetry/hit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ metric: "atsScans" })
      }).catch(() => {});
    } catch (e) {}

    updateStatus(score === null ? "Analysis complete · Limited job criteria" : `Analysis complete · ${score}% estimated compatibility`);
    if (placeholderPanel) placeholderPanel.style.display = 'none';
    resultsPanel.style.display = 'flex';
    window.JobXApplyAnalytics?.trackToolUse('ats-checker');
    resultsPanel.scrollIntoView({ block: 'start' });

  } catch (err) {
    clearResults();
    if (err.message === 'No readable text was found in this PDF. Upload a text-based PDF or DOCX.') {
      updateStatus('');
      setInputError('resume', 'This PDF has no selectable text. Paste the resume text or upload a searchable PDF or DOCX.', true);
    } else if (/^(?:This PDF is password protected|Reading the document took too long|Choose a PDF with at most)/.test(err.message)) {
      updateStatus('');
      setInputError('resume', err.message, true);
    } else {
      updateStatus('Analysis could not finish.');
      setInputError('analysis', 'Try again or paste the resume text directly.');
      document.getElementById('analysis-error').scrollIntoView({ block: 'nearest' });
      console.error(err);
    }
  } finally {
    runBtn.disabled = false;
    inputs.forEach(input => { input.disabled = false; });
    runBtn.innerHTML = `
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
      <span>Analyze match</span>
    `;
  }
});

function transferToResumeBuilder() {
  const parsed = lastParsedResumePayload;
  const email = localStorage.getItem("jxa_user_email");
  if (!email || parsed?.classification?.docType !== "resume" || !window.JXA_ProfileMapper) {
    showToast("Sign in and analyze a readable resume before creating a draft.", "error");
    return;
  }

  const records = [
    [parsed.experience.length, "experience"], [parsed.education.length, "education"],
    [parsed.projects.length, "project"], [parsed.certifications.length, "certification"]
  ].filter(([count]) => count).map(([count, name]) => `${count} ${name}`).join(", ");
  if (!window.confirm(`Open a separate draft with the extracted resume details${records ? " (" + records + ")" : ""}? You can review the fields before saving to your Career Profile.`)) return;
  try {
    const profile = JXA_ProfileMapper.mapParsedResumeToProfileDraft(parsed);
    sessionStorage.setItem("jxa_import_draft", JSON.stringify({ email, profile }));
    window.location.href = "resume-builder.html?mode=import";
  } catch {
    showToast("This document could not be transferred. Please try again.", "error");
  }
}

function applyResumeToProfile() {
  const parsed = lastParsedResumePayload;
  const email = localStorage.getItem("jxa_user_email");
  if (!email || parsed?.classification?.docType !== "resume") {
    showToast("Sign in and analyze a readable resume before importing it.", "error");
    return;
  }
  try {
    const { originalText, normalizedText, ...document } = parsed;
    sessionStorage.setItem("jxa_pending_resume_review", JSON.stringify({ email, document, fileName: fileNameText?.textContent || 'Resume' }));
    window.location.href = "profile-setup.html";
  } catch {
    showToast("This document could not be transferred for review.", "error");
  }
}

function switchAtsView(view) {
  const summaryTab = document.getElementById('tab-btn-summary');
  const visualizerTab = document.getElementById('tab-btn-visualizer');
  const summaryView = document.getElementById('view-summary');
  const visualizerView = document.getElementById('view-visualizer');

  if (view === 'summary') {
    summaryTab.classList.add('active');
    visualizerTab.classList.remove('active');
    summaryView.style.display = 'flex';
    visualizerView.style.display = 'none';
  } else {
    visualizerTab.classList.add('active');
    summaryTab.classList.remove('active');
    summaryView.style.display = 'none';
    visualizerView.style.display = 'flex';
  }
}

function renderHighlightedKeywords(pane, rawText, entries) {
  if (!pane) return;
  const text = String(rawText || '');
  if (!text) {
    pane.textContent = '';
    return;
  }
  const byKey = new Map();
  for (const entry of entries) {
    const kw = String((entry && entry.kw) || '').trim();
    if (kw.length < 2) continue;
    const lower = kw.toLowerCase();
    if (!byKey.has(lower)) {
      byKey.set(lower, { ...entry, kw });
    }
  }
  const deduped = Array.from(byKey.values()).sort((a, b) => b.kw.length - a.kw.length);
  if (!deduped.length) {
    pane.textContent = text;
    return;
  }
  const pattern = deduped.map(e => escapeRegex(e.kw)).join('|');
  const regex = new RegExp(`\\b(${pattern})\\b`, 'gi');
  const frag = document.createDocumentFragment();
  let lastIndex = 0;
  let match;
  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      frag.appendChild(document.createTextNode(text.slice(lastIndex, match.index)));
    }
    const matchedText = match[0];
    const meta = byKey.get(matchedText.toLowerCase());
    const mark = document.createElement('mark');
    mark.className = meta ? meta.cls : 'kw-hit';
    if (meta && meta.title) mark.title = meta.title;
    if (meta && meta.includeDataKeyword) mark.setAttribute('data-keyword', matchedText);
    mark.textContent = matchedText;
    frag.appendChild(mark);
    lastIndex = match.index + matchedText.length;
    if (match[0].length === 0) regex.lastIndex++;
  }
  if (lastIndex < text.length) {
    frag.appendChild(document.createTextNode(text.slice(lastIndex)));
  }
  pane.replaceChildren(frag);
}

function renderSideBySideVisualizer(jdRaw, resumeRaw, matchedKeywords, missingKeywords) {
  const jdPane = document.getElementById('visualizer-jd-content');
  const resumePane = document.getElementById('visualizer-resume-content');
  const statsEl = document.getElementById('visualizer-stats');
  const jdCountEl = document.getElementById('jd-kw-count');
  const resumeCountEl = document.getElementById('resume-kw-count');

  const totalMatched = (matchedKeywords || []).length;
  const totalMissing = (missingKeywords || []).length;
  const totalKeywords = totalMatched + totalMissing;

  statsEl.textContent = `${totalMatched} Matched - ${totalMissing} Missing`;
  jdCountEl.textContent = `${totalKeywords} Target Keywords`;
  resumeCountEl.textContent = `${totalMatched} Matched Occurrences`;

  // Sort keywords by length descending so longer compound terms match first in a single pass
  const sortedMatched = [...(matchedKeywords || [])].sort((a, b) => b.length - a.length);
  const sortedMissing = [...(missingKeywords || [])].sort((a, b) => b.length - a.length);

  // Single-pass highlight for Job Description text (matched + missing together)
  renderHighlightedKeywords(jdPane, jdRaw, [
    ...sortedMatched.map(kw => ({ kw, cls: 'kw-hit', title: 'Matched in Resume', includeDataKeyword: true })),
    ...sortedMissing.map(kw => ({ kw, cls: 'kw-miss', title: 'Missing from Resume', includeDataKeyword: false }))
  ]);

  // Single-pass highlight for Resume text with matched keywords
  renderHighlightedKeywords(resumePane, resumeRaw,
    sortedMatched.map(kw => ({ kw, cls: 'kw-hit', title: 'Matched in Job Description', includeDataKeyword: true }))
  );
}

function escapeRegex(string) {
  return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function focusKeyword(kw) {
  const resumePane = document.getElementById('visualizer-resume-content');
  const marks = resumePane.querySelectorAll('mark.kw-hit');
  let firstFound = null;
  marks.forEach(m => {
    if (m.textContent.toLowerCase() === kw.toLowerCase()) {
      m.classList.add('active-focus');
      if (!firstFound) firstFound = m;
      setTimeout(() => m.classList.remove('active-focus'), 2000);
    }
  });
  if (firstFound) {
    firstFound.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
}

function showLimitModal() {
  const modal = document.createElement('div');
  modal.style.position = 'fixed';
  modal.style.top = '0';
  modal.style.left = '0';
  modal.style.right = '0';
  modal.style.bottom = '0';
  modal.style.background = 'rgba(10,37,64,0.45)';
  modal.style.display = 'flex';
  modal.style.alignItems = 'center';
  modal.style.justifyContent = 'center';
  modal.style.zIndex = '99999';
  modal.innerHTML = `
    <div style="background: #FFFFFF; border: 1px solid #E3E8EE; padding: 36px; border-radius: 20px; box-shadow: 0 20px 50px rgba(10,37,64,0.18); max-width: 440px; text-align: center; margin: 20px;">
      <div style="font-family: 'Geist', system-ui, sans-serif; font-size: 26px; font-weight: 900; color: #635BFF; text-transform: uppercase; margin-bottom: 12px;">
        Limit Reached (1/1)
      </div>
      <p style="font-family: 'Geist', system-ui, sans-serif; font-size: 14px; color: #5F7089; margin-bottom: 24px; line-height: 1.6;">
        You have reached the free daily scan limit. Sign up for a free JobXApply account to unlock unlimited scans, save your results, and get auto-saving cover letters.
      </p>
      <div style="display: flex; gap: 12px; justify-content: center;">
        <a href="auth.html" class="btn btn-primary" style="text-decoration: none; padding: 12px 24px; line-height: 16px; font-family: 'Geist Mono', ui-monospace, monospace; font-size: 10px; font-weight: bold; text-transform: uppercase;">Get Unlimited Access</a>
        <button data-close-kw-modal="1" class="btn btn-ghost" style="padding: 12px 24px; line-height: 16px; font-family: 'Geist Mono', ui-monospace, monospace; font-size: 10px; font-weight: bold; text-transform: uppercase;">Close</button>
      </div>
    </div>
  `;
  document.body.appendChild(modal);
}

function escapeHtml(str) {
  if (!str) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

document.addEventListener("DOMContentLoaded", function () {
  var jd = document.getElementById("jd-input");
  if (jd) jd.addEventListener("input", onJdTextInput);
  document.addEventListener("click", function (e) {
    var vt = e.target && e.target.closest && e.target.closest("[data-ats-view]");
    if (vt) { switchAtsView(vt.dataset.atsView); return; }
    if (e.target && e.target.closest && e.target.closest("#btn-transfer-resume-builder")) { transferToResumeBuilder(); return; }
    if (e.target && e.target.closest && e.target.closest("#btn-apply-resume-profile")) { applyResumeToProfile(); return; }
    var kw = e.target && e.target.closest && e.target.closest("mark.kw-hit[data-keyword]");
    if (kw) { focusKeyword(kw.dataset.keyword); return; }
    var cm = e.target && e.target.closest && e.target.closest("[data-close-kw-modal]");
    if (cm && cm.parentElement && cm.parentElement.parentElement && cm.parentElement.parentElement.parentElement) {
      cm.parentElement.parentElement.parentElement.remove();
    }
  });
});
