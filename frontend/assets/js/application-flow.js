/**
 * JobXApply — Signature Application Flow Engine (Hero Prototype)
 * Connects Career Profile elements to Target ATS Form fields via coordinated SVG paths.
 */
(function () {
  const PROFILES = {
    swe: {
      initials: 'AS',
      name: 'Arjun Sharma',
      role: 'Software Engineer',
      email: 'arjun.sharma@example.com',
      education: 'B.Tech CS, NIT Surathkal',
      skills: 'TypeScript, React, Node.js, PostgreSQL',
      experience: '4 years · Backend & APIs',
      resume: 'Arjun_Sharma_SWE.pdf',
      links: 'linkedin.com/in/arjun-sharma',
      reviewAnswer: 'Review required: 30-day notice period'
    },
    analyst: {
      initials: 'PN',
      name: 'Priya Nair',
      role: 'Product Analyst',
      email: 'priya.nair@example.com',
      education: 'M.Sc. Statistics, Pune Univ.',
      skills: 'SQL, Python, Tableau, A/B Testing',
      experience: '3 years · Growth Analytics',
      resume: 'Priya_Nair_Analyst.pdf',
      links: 'linkedin.com/in/priya-nair',
      reviewAnswer: 'Review required: Confirm relocation'
    },
    grad: {
      initials: 'RV',
      name: 'Rohan Verma',
      role: 'Recent Graduate',
      email: 'rohan.verma@example.com',
      education: 'B.E. Computer Science, 2026',
      skills: 'Java, Spring Boot, Git, Docker',
      experience: '2 internships · Full-Stack',
      resume: 'Rohan_Verma_Resume.pdf',
      links: 'github.com/rohanverma',
      reviewAnswer: 'Review required: Graduation month'
    }
  };

  const PORTALS = {
    greenhouse: {
      url: 'boards.greenhouse.io/acme/48291',
      company: 'Acme Cloud · Bengaluru',
      roleTitle: 'Software Engineer, Platform',
      reviewLabel: 'Notice / Work auth',
      reviewValue: 'Review required: 30-day notice period'
    },
    workday: {
      url: 'acme.wd5.myworkdayjobs.com/apply',
      company: 'Acme Global · Hybrid',
      roleTitle: 'Application Form (Step 1 of 3)',
      reviewLabel: 'Relocation & start date',
      reviewValue: 'Review required: Confirm start date'
    },
    linkedin: {
      url: 'linkedin.com/jobs/view/409182736',
      company: 'Acme Systems · Remote',
      roleTitle: 'Easy Apply · Candidate Details',
      reviewLabel: 'Screening question',
      reviewValue: 'Review required: Confirm work auth'
    }
  };

  const FIELD_KEYS = [
    { key: 'name', color: '#FF8A3D', mode: 'match' },
    { key: 'email', color: '#F2467C', mode: 'match' },
    { key: 'education', color: '#7A3CFF', mode: 'match' },
    { key: 'skills', color: '#4B4DFF', mode: 'match' },
    { key: 'experience', color: '#3FD0FF', mode: 'match' },
    { key: 'resume', color: '#5B4BFF', mode: 'match' },
    { key: 'links', color: '#D97706', mode: 'review' }
  ];

  const hero = document.getElementById('jx-hero');
  const stage = document.getElementById('jx-flow-stage');
  const svg = document.getElementById('jx-flow-svg');
  if (!hero || !stage || !svg) return;

  const prefersReduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let currentProfile = 'swe';
  let currentPortal = 'greenhouse';
  let runToken = 0;
  let timers = [];

  const elAvatar = document.getElementById('jx-prof-avatar');
  const elName = document.getElementById('jx-prof-name');
  const elRole = document.getElementById('jx-prof-role');
  const elUrl = document.getElementById('jx-browser-url');
  const elFormRole = document.getElementById('jx-form-role');
  const elFormCompany = document.getElementById('jx-form-company');
  const elReviewLabel = document.getElementById('jx-review-label');
  const elExtBadge = document.getElementById('jx-ext-badge');
  const elReviewPill = document.getElementById('jx-review-pill');
  const replayBtn = document.getElementById('jx-replay-btn');

  function clearTimers() {
    timers.forEach((t) => clearTimeout(t));
    timers = [];
  }

  function schedule(fn, ms) {
    const id = setTimeout(fn, ms);
    timers.push(id);
    return id;
  }

  function updateStaticCopy() {
    const p = PROFILES[currentProfile];
    const portal = PORTALS[currentPortal];
    if (elAvatar) elAvatar.textContent = p.initials;
    if (elName) elName.textContent = p.name;
    if (elRole) elRole.textContent = p.role;
    if (elUrl) elUrl.textContent = portal.url;
    if (elFormRole) elFormRole.textContent = portal.roleTitle;
    if (elFormCompany) elFormCompany.textContent = portal.company;
    if (elReviewLabel) elReviewLabel.textContent = portal.reviewLabel;
  }

  function buildPaths() {
    if (window.innerWidth <= 780) {
      svg.innerHTML = '';
      return [];
    }
    const stageRect = stage.getBoundingClientRect();
    svg.setAttribute('viewBox', `0 0 ${stageRect.width} ${stageRect.height}`);
    svg.innerHTML = '';

    const paths = [];
    FIELD_KEYS.forEach((item) => {
      const tokenEl = stage.querySelector(`.jx-token[data-key="${item.key}"]`);
      const fieldEl = stage.querySelector(`.jx-field[data-key="${item.key}"]`);
      if (!tokenEl || !fieldEl) return;

      const tRect = tokenEl.getBoundingClientRect();
      const fRect = fieldEl.getBoundingClientRect();

      const x1 = tRect.right - stageRect.left;
      const y1 = tRect.top + tRect.height / 2 - stageRect.top;
      const x2 = fRect.left - stageRect.left;
      const y2 = fRect.top + fRect.height * 0.62 - stageRect.top;
      const dx = Math.max(36, (x2 - x1) * 0.52);

      const d = `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${(x1 + dx).toFixed(1)} ${y1.toFixed(1)}, ${(x2 - dx).toFixed(1)} ${y2.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`;

      const base = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      base.setAttribute('d', d);
      base.setAttribute('class', 'jx-flow-path-base');
      svg.appendChild(base);

      const active = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      active.setAttribute('d', d);
      active.setAttribute('class', 'jx-flow-path-active');
      active.setAttribute('stroke', item.color);
      const len = active.getTotalLength ? active.getTotalLength() : 180;
      active.style.strokeDasharray = `${len}`;
      active.style.strokeDashoffset = `${len}`;
      svg.appendChild(active);

      const packet = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      packet.setAttribute('r', '4');
      packet.setAttribute('fill', item.color);
      packet.setAttribute('class', 'jx-flow-packet');
      svg.appendChild(packet);

      paths.push({ key: item.key, mode: item.mode, active, packet, len });
    });

    return paths;
  }

  function resetFields() {
    FIELD_KEYS.forEach((item) => {
      const tokenEl = stage.querySelector(`.jx-token[data-key="${item.key}"]`);
      const fieldEl = stage.querySelector(`.jx-field[data-key="${item.key}"]`);
      if (tokenEl) tokenEl.classList.remove('is-sending', 'is-sent', 'is-review');
      if (fieldEl) {
        fieldEl.classList.remove('is-receiving', 'is-filled', 'is-review');
        const valEl = fieldEl.querySelector('.jx-field__value');
        const stEl = fieldEl.querySelector('.jx-field__status');
        if (valEl) valEl.textContent = item.mode === 'review' ? 'Waiting for portal check...' : 'Waiting for profile...';
        if (stEl) stEl.textContent = '';
      }
    });
    if (elExtBadge) {
      elExtBadge.classList.remove('is-active', 'is-done');
      elExtBadge.textContent = 'Ready to autofill';
    }
    if (elReviewPill) {
      elReviewPill.classList.remove('is-ready');
      elReviewPill.textContent = 'Connecting career profile...';
    }
    if (window.JobXRibbon) window.JobXRibbon.setFlowProgress(0);
  }

  function applyInstantState(paths) {
    const p = PROFILES[currentProfile];
    FIELD_KEYS.forEach((item, idx) => {
      const tokenEl = stage.querySelector(`.jx-token[data-key="${item.key}"]`);
      const fieldEl = stage.querySelector(`.jx-field[data-key="${item.key}"]`);
      const valEl = fieldEl && fieldEl.querySelector('.jx-field__value');
      const stEl = fieldEl && fieldEl.querySelector('.jx-field__status');
      const pathObj = paths[idx];

      if (item.mode === 'review') {
        if (tokenEl) tokenEl.classList.add('is-review');
        if (fieldEl) fieldEl.classList.add('is-review');
        if (valEl) valEl.textContent = PORTALS[currentPortal].reviewValue || p.reviewAnswer;
        if (stEl) stEl.textContent = 'Review';
      } else {
        if (tokenEl) tokenEl.classList.add('is-sent');
        if (fieldEl) fieldEl.classList.add('is-filled');
        if (valEl) valEl.textContent = p[item.key];
        if (stEl) stEl.textContent = 'Matched';
      }

      if (pathObj) {
        pathObj.active.classList.add('is-done');
        pathObj.active.style.strokeDashoffset = '0';
      }
    });

    if (elExtBadge) {
      elExtBadge.classList.add('is-done');
      elExtBadge.textContent = '6 matched · 1 review';
    }
    if (elReviewPill) {
      elReviewPill.classList.add('is-ready');
      elReviewPill.textContent = 'Ready for user review';
    }
  }

  function runSequence() {
    clearTimers();
    const myRun = ++runToken;
    updateStaticCopy();
    resetFields();
    const paths = buildPaths();

    if (prefersReduced) {
      applyInstantState(paths);
      return;
    }

    if (elExtBadge) {
      elExtBadge.classList.add('is-active');
      elExtBadge.textContent = 'Mapping fields...';
    }

    const p = PROFILES[currentProfile];
    const stepDelay = 190;
    const travelMs = 340;

    FIELD_KEYS.forEach((item, idx) => {
      schedule(() => {
        if (myRun !== runToken) return;
        const tokenEl = stage.querySelector(`.jx-token[data-key="${item.key}"]`);
        const fieldEl = stage.querySelector(`.jx-field[data-key="${item.key}"]`);
        const pathObj = paths[idx];

        if (tokenEl) tokenEl.classList.add('is-sending');
        if (fieldEl) fieldEl.classList.add('is-receiving');
        if (window.JobXRibbon) window.JobXRibbon.setFlowProgress((idx + 0.5) / FIELD_KEYS.length);

        if (pathObj) {
          pathObj.active.classList.add('is-traveling');
          pathObj.packet.classList.add('is-traveling');
          const animStart = performance.now();

          function tickPacket(now) {
            if (myRun !== runToken) return;
            const t = Math.min(1, (now - animStart) / travelMs);
            const eased = 1 - Math.pow(1 - t, 3);
            pathObj.active.style.strokeDashoffset = String(pathObj.len * (1 - eased));
            if (pathObj.active.getPointAtLength) {
              const pt = pathObj.active.getPointAtLength(pathObj.len * eased);
              pathObj.packet.setAttribute('cx', pt.x.toFixed(1));
              pathObj.packet.setAttribute('cy', pt.y.toFixed(1));
            }
            if (t < 1) {
              requestAnimationFrame(tickPacket);
            } else {
              pathObj.packet.classList.remove('is-traveling');
              pathObj.active.classList.add('is-done');
            }
          }
          requestAnimationFrame(tickPacket);
        }

        schedule(() => {
          if (myRun !== runToken) return;
          if (tokenEl) {
            tokenEl.classList.remove('is-sending');
            tokenEl.classList.add(item.mode === 'review' ? 'is-review' : 'is-sent');
          }
          if (fieldEl) {
            fieldEl.classList.remove('is-receiving');
            fieldEl.classList.add(item.mode === 'review' ? 'is-review' : 'is-filled');
            const valEl = fieldEl.querySelector('.jx-field__value');
            const stEl = fieldEl.querySelector('.jx-field__status');
            if (valEl) valEl.textContent = item.mode === 'review' ? (PORTALS[currentPortal].reviewValue || p.reviewAnswer) : p[item.key];
            if (stEl) stEl.textContent = item.mode === 'review' ? 'Review' : 'Matched';
          }

          if (idx === FIELD_KEYS.length - 1) {
            if (elExtBadge) {
              elExtBadge.classList.remove('is-active');
              elExtBadge.classList.add('is-done');
              elExtBadge.textContent = '6 matched · 1 review';
            }
            if (elReviewPill) {
              elReviewPill.classList.add('is-ready');
              elReviewPill.textContent = 'Ready for user review';
            }
            if (window.JobXRibbon) window.JobXRibbon.setFlowProgress(0.95);
          }
        }, travelMs);
      }, 220 + idx * stepDelay);
    });
  }

  // Profile selector
  document.querySelectorAll('.jx-profile-chip[data-profile]').forEach((btn) => {
    btn.addEventListener('click', () => {
      currentProfile = btn.dataset.profile;
      document.querySelectorAll('.jx-profile-chip[data-profile]').forEach((b) => {
        b.classList.toggle('is-active', b === btn);
      });
      runSequence();
    });
  });

  // Portal switcher
  document.querySelectorAll('.jx-portal-tab[data-portal]').forEach((tab) => {
    tab.addEventListener('click', () => {
      currentPortal = tab.dataset.portal;
      document.querySelectorAll('.jx-portal-tab[data-portal]').forEach((t) => {
        t.classList.toggle('is-active', t === tab);
        t.setAttribute('aria-selected', t === tab ? 'true' : 'false');
      });
      runSequence();
    });
  });

  if (replayBtn) {
    replayBtn.addEventListener('click', runSequence);
  }

  // Variant A / B switcher for Phase 2 preview review
  function setVariant(v) {
    const clean = v === 'b' ? 'b' : 'a';
    hero.setAttribute('data-variant', clean);
    document.querySelectorAll('.jx-variant-switcher__btn[data-variant]').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.variant === clean);
    });
    if (window.JobXRibbon) window.JobXRibbon.setVariant(clean);
    requestAnimationFrame(() => runSequence());
  }

  const urlParams = new URLSearchParams(window.location.search);
  const initialVariant = urlParams.get('hero') === 'b' ? 'b' : 'a';

  document.querySelectorAll('.jx-variant-switcher__btn[data-variant]').forEach((btn) => {
    btn.addEventListener('click', () => setVariant(btn.dataset.variant));
  });

  let resizeTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      const paths = buildPaths();
      applyInstantState(paths);
    }, 120);
  });

  // Kick off after initial layout settle
  setVariant(initialVariant);
})();
