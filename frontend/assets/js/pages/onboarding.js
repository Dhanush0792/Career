// Must be authenticated to run onboarding
requireAuth();
if (localStorage.getItem('jxa_role') === 'admin') {
  window.location.replace('admin/index.html');
}

(function initOnboarding() {
  // If user already completed onboarding, send straight to dashboard cleanly
  const cachedState = (typeof getCachedProfileState === 'function') ? getCachedProfileState() : null;
  const cachedProfile = cachedState?.profile || {};
  if (localStorage.getItem('jxa_onboarding_done') === '1' || cachedProfile.onboardingCompleted === true) {
    window.location.replace('dashboard.html');
    return;
  }

  const userEmail = localStorage.getItem('jxa_user_email') || '';
  const rawName = localStorage.getItem('jxa_user_name') || (userEmail ? userEmail.split('@')[0] : 'Friend');
  const firstName = rawName.split(/\s+/)[0].replace(/[^a-zA-Z0-9._-]/g, '') || 'Friend';
  const displayName = firstName.charAt(0).toUpperCase() + firstName.slice(1);

  const welcomeHeading = document.getElementById('welcome-heading');
  if (welcomeHeading) {
    welcomeHeading.textContent = `WELCOME TO JOBXAPPLY, ${displayName.toUpperCase()}!`;
  }

  const topPill = document.getElementById('top-step-pill');
  const stages = {
    welcome: document.getElementById('stage-welcome'),
    questions: document.getElementById('stage-questions'),
    crafting: document.getElementById('stage-crafting'),
    plans: document.getElementById('stage-plans'),
    payment: document.getElementById('stage-payment')
  };

  function showStage(key, pillText) {
    Object.values(stages).forEach(el => el && el.classList.remove('active'));
    if (stages[key]) stages[key].classList.add('active');
    if (topPill && pillText) topPill.textContent = pillText;
    const railSteps = document.querySelectorAll('.rail-step');
    const activeIdx = key === 'welcome' ? 0 : (key === 'questions' ? 1 : 2);
    railSteps.forEach((el, idx) => el.classList.toggle('active', idx === activeIdx));
    if (typeof currentStageKey !== 'undefined') {
      currentStageKey = key;
      if ((key === 'questions' || key === 'plans') && typeof saveOnboardingDraft === 'function') {
        saveOnboardingDraft();
      }
    }
  }

  // Answers state
  const draftUserKey = 'jxa_onboarding_draft_' + (localStorage.getItem('jxa_user_email') || 'anon').toLowerCase().replace(/[^a-z0-9@._-]/g, '');
  const answers = {
    goal: '',
    experienceLevel: '',
    portals: [],
    acquisitionSource: '',
    acquisitionOtherText: '',
    acquisitionStatus: ''
  };

  const ACQUISITION_OPTIONS = [
    { val: 'reddit', label: 'Reddit' },
    { val: 'linkedin', label: 'LinkedIn' },
    { val: 'x', label: 'X (Twitter)' },
    { val: 'google_search', label: 'Google Search' },
    { val: 'other_search', label: 'Bing / Other search engines' },
    { val: 'chatgpt', label: 'ChatGPT' },
    { val: 'claude', label: 'Claude' },
    { val: 'gemini', label: 'Gemini' },
    { val: 'perplexity', label: 'Perplexity' },
    { val: 'youtube', label: 'YouTube' },
    { val: 'instagram', label: 'Instagram' },
    { val: 'facebook', label: 'Facebook' },
    { val: 'word_of_mouth', label: 'Friends / Family' },
    { val: 'college', label: 'College / University' },
    { val: 'edge_store', label: 'Microsoft Edge Add-ons' },
    { val: 'chrome_store', label: 'Chrome Web Store' },
    { val: 'blog', label: 'Blog / Online article' },
    { val: 'other', label: 'Other' },
    { val: 'unknown', label: 'Cannot remember' }
  ];

  const QUESTIONS = [
    {
      id: 'goal',
      kicker: 'QUESTION 1 OF 4',
      title: 'What is your main goal right now?',
      sub: 'We will tailor your tools and workflow around what matters most to you.',
      type: 'single',
      options: [
        { val: 'first_job', title: 'Land my first job or internship', desc: 'Build an ATS-ready fresher resume and apply quickly.' },
        { val: 'switch_role', title: 'Switch to a better role / company', desc: 'Target higher-paying roles with tailored resumes & cover letters.' },
        { val: 'fast_apply', title: 'Apply to 50+ jobs faster', desc: 'Use 1-click browser autofill to skip repetitive 10-minute forms.' },
        { val: 'beat_ats', title: 'Fix my resume to pass ATS filters', desc: 'Score my resume against job descriptions and close keyword gaps.' }
      ]
    },
    {
      id: 'experienceLevel',
      kicker: 'QUESTION 2 OF 4',
      title: 'What is your current experience level?',
      sub: 'This sets your default resume structure and profile fields.',
      type: 'single',
      options: [
        { val: 'Fresher', title: 'Student / Fresher (0–1 years)', desc: 'Highlight education, projects, and technical skills first.' },
        { val: 'Experienced_1_3', title: 'Early Career (1–3 years)', desc: 'Balance work history, measurable impact, and core skills.' },
        { val: 'Experienced_3_plus', title: 'Mid to Senior (3+ years)', desc: 'Lead with career achievements, leadership, and system impact.' }
      ]
    },
    {
      id: 'portals',
      kicker: 'QUESTION 3 OF 4',
      title: 'Which job portals do you use most?',
      sub: 'Select one or more portals so we can prioritize your autofill maps.',
      type: 'multi',
      options: [
        { val: 'LinkedIn', label: 'LinkedIn' },
        { val: 'Naukri', label: 'Naukri' },
        { val: 'Workday', label: 'Workday' },
        { val: 'Greenhouse / Lever', label: 'Greenhouse / Lever' },
        { val: 'Indeed', label: 'Indeed' },
        { val: 'Internshala', label: 'Internshala' }
      ]
    },
    {
      id: 'acquisitionSource',
      kicker: 'QUESTION 4 OF 4',
      title: 'How did you hear about us?',
      sub: 'Help us understand how you discovered JobXApply. Your answer is optional and never affects your plan or features.',
      type: 'acquisition',
      options: ACQUISITION_OPTIONS
    }
  ];

  let qIndex = 0;
  let currentStageKey = 'welcome';
  const qKicker = document.getElementById('q-kicker');
  const qTitle = document.getElementById('q-title');
  const qSub = document.getElementById('q-sub');
  const qBody = document.getElementById('q-body');
  const qBar = document.getElementById('q-progress-bar');
  const btnQNext = document.getElementById('btn-q-next');
  const btnQBack = document.getElementById('btn-q-back');
  const btnQSkip = document.getElementById('btn-q-skip');

  function saveOnboardingDraft() {
    try {
      const payload = JSON.stringify({ stage: currentStageKey, qIndex, answers, savedAt: Date.now() });
      sessionStorage.setItem(draftUserKey, payload);
      localStorage.setItem(draftUserKey, payload);
    } catch (_) {}
  }

  function clearOnboardingDraft() {
    try {
      sessionStorage.removeItem(draftUserKey);
      localStorage.removeItem(draftUserKey);
    } catch (_) {}
  }

  function restoreOnboardingDraft() {
    try {
      const raw = sessionStorage.getItem(draftUserKey) || localStorage.getItem(draftUserKey);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed && parsed.answers) {
        Object.assign(answers, parsed.answers);
      }
      if (typeof parsed.qIndex === 'number' && parsed.qIndex >= 0 && parsed.qIndex < QUESTIONS.length) {
        qIndex = parsed.qIndex;
      }
      if (parsed.stage === 'questions') {
        renderQuestion();
        showStage('questions', 'STEP 2 // YOUR GOALS');
      } else if (parsed.stage === 'plans') {
        showStage('plans', 'STEP 4 // CHOOSE PLAN');
      }
    } catch (_) {}
  }

  function renderQuestion() {
    const q = QUESTIONS[qIndex];
    qKicker.textContent = q.kicker;
    qTitle.textContent = q.title;
    qSub.textContent = q.sub;
    qBar.style.width = `${((qIndex + 1) / QUESTIONS.length) * 100}%`;
    btnQNext.textContent = qIndex === QUESTIONS.length - 1 ? 'Build My Workspace →' : 'Continue →';
    if (btnQSkip) btnQSkip.style.display = q.type === 'acquisition' ? 'inline-flex' : 'none';
    saveOnboardingDraft();

    if (q.type === 'single') {
      const currentVal = answers[q.id];
      btnQNext.disabled = !currentVal;
      qBody.innerHTML = `<div class="options-grid">
        ${q.options.map(opt => `
          <button type="button" class="opt-card ${currentVal === opt.val ? 'selected' : ''}" data-val="${opt.val}">
            <span class="opt-title">${opt.title}</span>
            <span class="opt-desc">${opt.desc}</span>
          </button>
        `).join('')}
      </div>`;
      qBody.querySelectorAll('.opt-card').forEach(btn => {
        btn.addEventListener('click', () => {
          answers[q.id] = btn.dataset.val;
          renderQuestion();
        });
      });
    } else if (q.type === 'multi') {
      btnQNext.disabled = answers.portals.length === 0;
      qBody.innerHTML = `<div class="chips-wrap">
        ${q.options.map(opt => `
          <button type="button" class="portal-chip ${answers.portals.includes(opt.val) ? 'selected' : ''}" data-val="${opt.val}">
            ${opt.label}
          </button>
        `).join('')}
      </div>`;
      qBody.querySelectorAll('.portal-chip').forEach(chip => {
        chip.addEventListener('click', () => {
          const val = chip.dataset.val;
          if (answers.portals.includes(val)) {
            answers.portals = answers.portals.filter(p => p !== val);
          } else {
            answers.portals.push(val);
          }
          renderQuestion();
        });
      });
    } else if (q.type === 'acquisition') {
      const currentVal = answers.acquisitionSource || '';
      btnQNext.disabled = !currentVal;
      qBody.innerHTML = `
        <div class="chips-wrap" role="radiogroup" aria-label="How did you hear about us?" id="acq-radiogroup" style="gap:10px;">
          ${q.options.map((opt, idx) => {
            const selected = currentVal === opt.val;
            return `<button type="button" role="radio" aria-checked="${selected ? 'true' : 'false'}" tabindex="${selected || (!currentVal && idx === 0) ? '0' : '-1'}" class="portal-chip ${selected ? 'selected' : ''}" data-val="${opt.val}">${opt.label}</button>`;
          }).join('')}
        </div>
        <div id="acq-other-wrap" style="margin-top:14px;display:${currentVal === 'other' ? 'block' : 'none'};">
          <label for="acq-other-input" style="display:block;font-family:var(--mono);font-size:11px;color:var(--muted);margin-bottom:6px;text-transform:uppercase;">
            Optional details (max 150 chars — please do not enter personal names)
          </label>
          <input type="text" id="acq-other-input" maxlength="150" placeholder="e.g., Tech newsletter, podcast, job board..."
            style="width:100%;box-sizing:border-box;padding:10px 12px;border-radius:10px;border:1px solid #E3E8EE;background:#FFFFFF;color:#0A2540;font-family:var(--body);font-size:14px;">
          <div id="acq-other-count" style="font-family:var(--mono);font-size:11px;color:var(--muted);margin-top:4px;text-align:right;">0 / 150</div>
        </div>
      `;
      const radios = Array.from(qBody.querySelectorAll('[role="radio"]'));
      radios.forEach((btn, idx) => {
        btn.addEventListener('click', () => {
          answers.acquisitionSource = btn.dataset.val;
          answers.acquisitionStatus = 'answered';
          if (answers.acquisitionSource !== 'other') answers.acquisitionOtherText = '';
          renderQuestion();
        });
        btn.addEventListener('keydown', (ev) => {
          let nextIdx = -1;
          if (ev.key === 'ArrowRight' || ev.key === 'ArrowDown') nextIdx = (idx + 1) % radios.length;
          else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp') nextIdx = (idx - 1 + radios.length) % radios.length;
          else if (ev.key === ' ' || ev.key === 'Enter') {
            ev.preventDefault();
            btn.click();
            return;
          }
          if (nextIdx >= 0) {
            ev.preventDefault();
            radios[nextIdx].focus();
          }
        });
      });
      const otherInput = document.getElementById('acq-other-input');
      const otherCount = document.getElementById('acq-other-count');
      if (otherInput) {
        otherInput.value = (answers.acquisitionOtherText || '').slice(0, 150);
        if (otherCount) otherCount.textContent = `${otherInput.value.length} / 150`;
        otherInput.addEventListener('input', () => {
          answers.acquisitionOtherText = otherInput.value.slice(0, 150);
          if (otherCount) otherCount.textContent = `${answers.acquisitionOtherText.length} / 150`;
          saveOnboardingDraft();
        });
      }
    }
  }

  const chkAge18 = document.getElementById('chk-age-18');
  const chkLegalRequired = document.getElementById('chk-legal-required');
  const chkAnalyticsOpt = document.getElementById('chk-analytics-opt');
  const btnStartQuestions = document.getElementById('btn-start-questions');

  function syncOnboardingGateButton() {
    if (!btnStartQuestions) return;
    btnStartQuestions.disabled = !(chkAge18 && chkAge18.checked && chkLegalRequired && chkLegalRequired.checked);
  }
  if (chkAge18) chkAge18.addEventListener('change', syncOnboardingGateButton);
  if (chkLegalRequired) chkLegalRequired.addEventListener('change', syncOnboardingGateButton);

  btnStartQuestions.addEventListener('click', async () => {
    if (!chkAge18 || !chkAge18.checked || !chkLegalRequired || !chkLegalRequired.checked) return;
    const analyticsOptIn = !!(chkAnalyticsOpt && chkAnalyticsOpt.checked);
    localStorage.setItem('jxa_analytics_opt_out', analyticsOptIn ? '0' : '1');

    btnStartQuestions.disabled = true;
    const origText = btnStartQuestions.textContent;
    btnStartQuestions.textContent = 'Saving Consent...';
    try {
      const apiBase = (typeof SYNC_API !== 'undefined') ? SYNC_API : '/api';
      const token = (typeof getAuthToken === 'function') ? getAuthToken() : (localStorage.getItem('jxa_token') || '');
      const res = await fetch(`${apiBase}/legal/accept`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { 'Authorization': `Bearer ${token}` } : {})
        },
        body: JSON.stringify({
          acceptTerms: true,
          acceptPrivacy: true,
          ageConfirmed18Plus: true,
          analyticsOptIn
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Could not record legal acceptance. Please try again.');
      }
      qIndex = 0;
      renderQuestion();
      showStage('questions', 'STEP 2 // YOUR GOALS');
    } catch (err) {
      alert(err.message || 'Unable to save consent right now.');
    } finally {
      btnStartQuestions.textContent = origText;
      btnStartQuestions.disabled = !(chkLegalRequired && chkLegalRequired.checked);
    }
  });

  btnQBack.addEventListener('click', () => {
    if (qIndex > 0) {
      qIndex--;
      renderQuestion();
    } else {
      showStage('welcome', 'STEP 1 // WELCOME');
    }
  });

  async function submitAcquisitionAttribution(statusOverride) {
    const status = statusOverride || (answers.acquisitionSource ? 'answered' : 'skipped');
    answers.acquisitionStatus = status;
    saveOnboardingDraft();
    try {
      const apiBase = (typeof SYNC_API !== 'undefined') ? SYNC_API : '/api';
      const token = (typeof getAuthToken === 'function') ? getAuthToken() : (localStorage.getItem('jxa_token') || '');
      const observedAttribution = (typeof getCapturedAcquisitionAttribution === 'function')
        ? getCapturedAcquisitionAttribution()
        : null;
      await fetch(`${apiBase}/acquisition`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { 'Authorization': `Bearer ${token}` } : {})
        },
        body: JSON.stringify({
          responseStatus: status,
          reportedSource: status === 'answered' ? answers.acquisitionSource : null,
          reportedSourceDetails: (status === 'answered' && answers.acquisitionSource === 'other')
            ? (answers.acquisitionOtherText || '').slice(0, 150)
            : null,
          observedAttribution
        })
      });
    } catch (err) {
      console.warn('Acquisition attribution save notice:', err);
    }
  }

  btnQNext.addEventListener('click', async () => {
    if (qIndex < QUESTIONS.length - 1) {
      qIndex++;
      renderQuestion();
    } else {
      await submitAcquisitionAttribution('answered');
      runCraftingSequence();
    }
  });

  if (btnQSkip) {
    btnQSkip.addEventListener('click', async () => {
      answers.acquisitionSource = '';
      answers.acquisitionOtherText = '';
      await submitAcquisitionAttribution('skipped');
      runCraftingSequence();
    });
  }

  // Restore any interrupted onboarding session & double-check server onboarding status
  restoreOnboardingDraft();
  (async function verifyServerOnboardingStatus() {
    try {
      const apiBase = (typeof SYNC_API !== 'undefined') ? SYNC_API : '/api';
      const token = (typeof getAuthToken === 'function') ? getAuthToken() : (localStorage.getItem('jxa_token') || '');
      if (!token) return;
      const res = await fetch(`${apiBase}/profile`, {
        headers: { 'Authorization': `Bearer ${token}` },
        cache: 'no-store'
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.profile?.onboardingCompleted === true) {
          localStorage.setItem('jxa_onboarding_done', '1');
          clearOnboardingDraft();
          window.location.replace('dashboard.html');
        }
      }
    } catch (_) {}
  })();

  // Stage 3: Crafting Your Experience Loader
  function runCraftingSequence() {
    showStage('crafting', 'STEP 3 // SETTING UP');
    const headline = document.getElementById('craft-headline');
    const subtext = document.getElementById('craft-subtext');
    const bar = document.getElementById('craft-bar');

    const steps = [
      { pct: 25, head: 'Crafting your experience...', sub: 'Mapping your career goals and portal preferences...' },
      { pct: 55, head: 'Making everything ready...', sub: 'Configuring ATS resume analyzer & 1-click autofill...' },
      { pct: 82, head: 'Syncing your progress...', sub: 'Preparing your master profile & extension bridge...' },
      { pct: 100, head: 'Planning your career launchpad...', sub: 'All set! Loading your plan options...' }
    ];

    let idx = 0;
    function tick() {
      const s = steps[idx];
      headline.textContent = s.head;
      subtext.textContent = s.sub;
      bar.style.width = s.pct + '%';
      idx++;
      if (idx < steps.length) {
        setTimeout(tick, 800);
      } else {
        setTimeout(() => {
          showStage('plans', 'STEP 4 // CHOOSE PLAN');
        }, 700);
      }
    }
    tick();
  }

  // Persist onboarding preferences and completion state
  async function persistOnboardingChoice(tier) {
    localStorage.setItem('jxa_onboarding_done', '1');
    localStorage.setItem('jxa_tier', tier);
    localStorage.setItem('jxa_onboarding_goals', JSON.stringify(answers));
    clearOnboardingDraft();

    const employmentStatus = answers.experienceLevel === 'Fresher' ? 'Fresher' : 'Experienced';
    const existing = (typeof getProfile === 'function') ? getProfile() : {};
    const mergedProfile = {
      ...existing,
      email: existing.email || userEmail,
      employmentStatus: existing.employmentStatus || employmentStatus,
      onboardingCompleted: true,
      onboardingGoals: answers
    };

    try {
      localStorage.setItem('jxa_local_profile', JSON.stringify(mergedProfile));
      if (typeof saveProfile === 'function') {
        await saveProfile(mergedProfile);
      }
    } catch (err) {
      console.warn('Onboarding save notice:', err);
    }
  }

  // Free Plan Selection
  const btnFree = document.getElementById('btn-choose-free');
  async function completeWithFree() {
    btnFree.disabled = true;
    btnFree.textContent = 'Setting up Free Workspace...';
    await persistOnboardingChoice('free');
    sessionStorage.setItem('jxa_welcome_type', 'new');
    window.location.replace('profile-setup.html?onboarding=1&welcome=new');
  }
  btnFree.addEventListener('click', completeWithFree);

  // Pro Plan Selection -> Stage 5 Razorpay Payment & Sync
  const paySpinner = document.getElementById('pay-spinner');
  const payTitle = document.getElementById('pay-title');
  const payMsg = document.getElementById('pay-msg');
  const payErrorBox = document.getElementById('pay-error-box');
  const payFallbackActions = document.getElementById('pay-fallback-actions');

  function showPaymentError(msg) {
    if (paySpinner) paySpinner.style.display = 'none';
    if (payTitle) payTitle.textContent = 'PAYMENT NOT COMPLETED';
    if (payMsg) payMsg.textContent = 'If funds were debited, click Recover Payment before trying again. Otherwise you can retry or continue with Free.';
    if (payErrorBox) {
      payErrorBox.textContent = msg;
      payErrorBox.style.display = 'block';
    }
    if (payFallbackActions) payFallbackActions.style.display = 'flex';
  }

  function startRazorpayProFlow() {
    JobXApplyPaywall.show({
      title: 'Review your upgrade',
      message: 'You can continue with Free or choose 30 days of Pro.',
      onSuccess: async () => {
        await persistOnboardingChoice('pro');
        if (payTitle) payTitle.textContent = 'PRO ACCOUNT ACTIVATED!';
        if (payMsg) payMsg.textContent = '30-day prepaid Pro access verified and synced. Opening profile setup...';
        sessionStorage.setItem('jxa_welcome_type', 'new');
        if (typeof showToast === 'function') {
          showToast('Welcome to JobXApply Pro! Payment verified.', 'success');
        }
        setTimeout(() => {
          window.location.replace('profile-setup.html?onboarding=1&welcome=pro');
        }, 1200);
      },
      onError: (errMsg) => {
        showPaymentError(errMsg);
      }
    });
  }

  document.getElementById('btn-choose-pro').addEventListener('click', startRazorpayProFlow);
  document.getElementById('btn-retry-payment').addEventListener('click', startRazorpayProFlow);
  document.getElementById('btn-recover-payment').addEventListener('click', () => {
    if (typeof JobXApplyCheckout === 'undefined') return;
    JobXApplyCheckout.recoverPendingPayment(null, {
      onState: (_, msg) => { if (payMsg) payMsg.textContent = msg; },
      onSuccess: async () => {
        await persistOnboardingChoice('pro');
        setTimeout(() => window.location.replace('profile-setup.html?onboarding=1&welcome=pro'), 1000);
      },
      onError: (errMsg) => showPaymentError(errMsg)
    });
  });
  document.getElementById('btn-switch-free').addEventListener('click', completeWithFree);
})();
