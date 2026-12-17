requireAuth();
renderNav(document.getElementById('main-nav'), 'dashboard.html');

(function () {
  const RM = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const esc = s => String(s || '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const DAY = 86400000;
  const MO = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const fd = ms => { const d = new Date(ms); return `${d.getDate()} ${MO[d.getMonth()]}`; };

  let currentWeeks = 12;
  let hasAnimatedOnce = false;
  let lastProfile = null;
  let profileFetchFailed = false;

  // Tooltip
  const tip = document.getElementById('jxa-tip');
  const hideTip = () => {
    if (!tip) return;
    tip.classList.remove('o');
    tip.hidden = true;
  };
  document.addEventListener('mousemove', e => {
    const t = e.target.closest('[data-tip]');
    if (!t) {
      hideTip();
      const xh = document.getElementById('xh');
      if (xh) xh.setAttribute('opacity', '0');
      return;
    }
    if (tip) {
      tip.textContent = t.dataset.tip;
      tip.hidden = false;
      tip.classList.add('o');
      tip.style.left = Math.min(window.innerWidth - tip.offsetWidth - 8, e.clientX + 14) + 'px';
      tip.style.top = (e.clientY + 16) + 'px';
    }
    const h = t.closest('.hv');
    const xh = document.getElementById('xh');
    if (h && xh) {
      xh.setAttribute('x1', h.dataset.x);
      xh.setAttribute('x2', h.dataset.x);
      xh.setAttribute('opacity', '1');
    }
  });
  document.addEventListener('mouseleave', hideTip);

  function setGreeting(profile) {
    const hr = new Date().getHours();
    const gr = hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening';
    const email = localStorage.getItem('jxa_user_email') || '';
    const rawName = (profile && (profile.firstName || (profile.fullName ? profile.fullName.split(' ')[0] : ''))) ||
      localStorage.getItem('jxa_user_name') || (email ? email.split('@')[0] : 'there');
    const cleanName = rawName ? rawName.charAt(0).toUpperCase() + rawName.slice(1) : 'there';
    const h1 = document.getElementById('dash-greeting-h1');
    const sub = document.getElementById('dash-date-sub');
    if (h1) h1.textContent = `${gr}, ${cleanName}`;
    if (sub) {
      const dateStr = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
      sub.textContent = `${dateStr}. Here is your search at a glance.`;
    }
  }

  function countUp(el, to, suffix = '') {
    if (!el) return;
    if (RM || hasAnimatedOnce) { el.textContent = to + suffix; return; }
    const t0 = performance.now();
    (function step(now) {
      const p = Math.min(1, (now - t0) / 450);
      const ease = 1 - Math.pow(1 - p, 3);
      el.textContent = Math.round(to * ease) + suffix;
      if (p < 1) requestAnimationFrame(step);
    })(t0);
  }

  function sparkSvg(vals, col) {
    const w = 92, h = 34;
    const arr = vals && vals.length >= 2 ? vals : [0, 0];
    const max = Math.max(...arr, 1);
    const pts = arr.map((x, i) => [i / (arr.length - 1) * w, h - 3 - (x / max) * (h - 8)]);
    const d = pts.map((q, i) => (i ? 'L' : 'M') + q[0].toFixed(1) + ' ' + q[1].toFixed(1)).join('');
    return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true"><path d="${d}L${w} ${h}L0 ${h}Z" fill="${col}" opacity=".12"/><path class="dr" pathLength="1" d="${d}" fill="none" stroke="${col}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  }

  function areaSvg(vals, labels, col = '#635BFF') {
    const W = 700, H = 250, L = 34, R = 10, T = 14, B = 28;
    const maxVal = Math.max(...vals, 0);
    const m = Math.max(4, Math.ceil(maxVal / 4) * 4);
    const X = i => L + (vals.length > 1 ? i / (vals.length - 1) : 0) * (W - L - R);
    const Y = x => T + (1 - x / m) * (H - T - B);
    let g = '';
    for (let i = 0; i <= 4; i++) {
      const y = T + i / 4 * (H - T - B);
      g += `<line x1="${L}" x2="${W - R}" y1="${y}" y2="${y}" stroke="#EEF1F6"/><text x="${L - 8}" y="${y + 4}" text-anchor="end" font-size="11" fill="#5F7089">${Math.round(m * (1 - i / 4))}</text>`;
    }
    let d = `M${X(0)} ${Y(vals[0] || 0)}`;
    for (let i = 1; i < vals.length; i++) {
      const a = X(i - 1), b = X(i), mid = (a + b) / 2;
      d += `C${mid} ${Y(vals[i - 1])} ${mid} ${Y(vals[i])} ${b} ${Y(vals[i])}`;
    }
    const xl = labels.map((t, i) => (i % 2 === 0 || vals.length < 8) ? `<text x="${X(i)}" y="${H - 8}" text-anchor="middle" font-size="11" fill="#5F7089">${esc(t)}</text>` : '').join('');
    const segW = (W - L - R) / Math.max(1, vals.length - 1);
    const hit = vals.map((x, i) => `<rect x="${X(i) - segW / 2}" y="${T}" width="${segW}" height="${H - T - B}" fill="transparent" data-tip="${esc(labels[i])}: ${x} application${x === 1 ? '' : 's'}" class="hv" data-x="${X(i)}"/>`).join('');
    return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Applications over time"><defs><linearGradient id="jxa-ga" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${col}" stop-opacity=".28"/><stop offset="1" stop-color="${col}" stop-opacity="0"/></linearGradient></defs>${g}<path class="fadeIn" d="${d}L${X(vals.length - 1)} ${H - B}L${X(0)} ${H - B}Z" fill="url(#jxa-ga)"/><path class="dr" pathLength="1" d="${d}" fill="none" stroke="${col}" stroke-width="2.5" stroke-linecap="round"/>${vals.map((x, i) => `<circle class="fadeIn" cx="${X(i)}" cy="${Y(x)}" r="3.5" fill="#fff" stroke="${col}" stroke-width="2"/>`).join('')}<line id="xh" y1="${T}" y2="${H - B}" stroke="${col}" stroke-opacity=".35" stroke-dasharray="3 3" opacity="0"/>${xl}${hit}</svg>`;
  }

  function donutSvg(counts, total) {
    const defs = window.JXA_ANALYTICS.STAGE_DEFS;
    const denom = total > 0 ? total : 1;
    const r = 54, C = 2 * Math.PI * r;
    let acc = 0, segs = '';
    if (total > 0) {
      counts.forEach((n, i) => {
        if (!n) return;
        const len = (n / denom) * C;
        segs += `<circle class="sg" cx="70" cy="70" r="${r}" fill="none" stroke="${defs[i].color}" stroke-width="16" stroke-dasharray="${Math.max(0, len - 3)} ${C}" stroke-dashoffset="${-acc}" transform="rotate(-90 70 70)" data-tip="${defs[i].label}: ${n} (${Math.round((n / total) * 100)}%)"/>`;
        acc += len;
      });
    }
    return `<svg viewBox="0 0 140 140" width="150" height="150" role="img" aria-label="Pipeline by stage"><circle cx="70" cy="70" r="${r}" fill="none" stroke="#F0F3F8" stroke-width="16"/>${segs}<text x="70" y="68" text-anchor="middle" font-size="26" fill="#0A2540" letter-spacing="-1">${total}</text><text x="70" y="85" text-anchor="middle" font-size="10.5" fill="#5F7089">applications</text></svg>`;
  }

  function ringSvg(pct) {
    const sz = 120, r = sz / 2 - 9, C = 2 * Math.PI * r;
    const offset = (C * (1 - Math.min(100, Math.max(0, pct)) / 100)).toFixed(2);
    return `<svg width="${sz}" height="${sz}" viewBox="0 0 ${sz} ${sz}" role="img" aria-label="Profile readiness ${pct}%"><defs><linearGradient id="jxa-rg" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#FFA45C"/><stop offset=".55" stop-color="#F2467C"/><stop offset="1" stop-color="#635BFF"/></linearGradient></defs><circle cx="${sz/2}" cy="${sz/2}" r="${r}" fill="none" stroke="#F0F3F8" stroke-width="10"/><circle id="comp-bar" cx="${sz/2}" cy="${sz/2}" r="${r}" fill="none" stroke="url(#jxa-rg)" stroke-width="10" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${RM ? offset : C}" data-c="${C}" data-p="${pct}" transform="rotate(-90 ${sz/2} ${sz/2})" style="transition:stroke-dashoffset 1.4s var(--out)"/><text id="comp-pct" x="${sz/2}" y="${sz/2 + 8}" text-anchor="middle" font-size="26" fill="#0A2540" letter-spacing="-1">${RM ? pct + '%' : '0%'}</text></svg>`;
  }

  function renderDashboardAnalytics() {
    const apps = typeof loadApplications === 'function' ? loadApplications() : [];
    const A = window.JXA_ANALYTICS.computeTrackerAnalytics(apps);
    const defs = window.JXA_ANALYTICS.STAGE_DEFS;

    // Metric Cards
    countUp(document.getElementById('m-total'), A.total);
    countUp(document.getElementById('m-active'), A.active);
    countUp(document.getElementById('m-rate'), A.responseRate, '%');
    countUp(document.getElementById('m-offers'), A.offers);

    document.getElementById('m-total-sub').textContent = `+${A.weekly12[11]} this week`;
    const actSub = document.getElementById('m-active-sub');
    actSub.textContent = `${A.stalled} stalled 14d+`;
    actSub.className = `dl ${A.stalled > 0 ? 'dn' : 'up'}`;
    document.getElementById('m-rate-sub').textContent = A.submitted ? `${A.interviews + A.offers} of ${A.submitted} sent` : 'no submissions yet';
    document.getElementById('m-offers-sub').textContent = `${A.interviews} in interview`;

    const cum = A.weekly12.map((_, i) => A.weekly12.slice(0, i + 1).reduce((a, b) => a + b, 0));
    document.getElementById('spark-0').innerHTML = sparkSvg(A.weekly12, '#635BFF');
    document.getElementById('spark-1').innerHTML = sparkSvg(cum, '#FF8A3D');
    document.getElementById('spark-2').innerHTML = sparkSvg(A.weekly12, '#15BE53');
    document.getElementById('spark-3').innerHTML = sparkSvg(A.weekly12.map(x => (x > 0 && A.offers > 0) ? 1 : 0), '#F2467C');

    // Area Chart
    const vals = currentWeeks === 4 ? A.weekly4 : A.weekly12;
    const labels = vals.map((_, i) => i === vals.length - 1 ? 'This wk' : `${vals.length - 1 - i}w`);
    document.getElementById('ac').innerHTML = areaSvg(vals, labels);

    // Donut & Legend
    document.getElementById('donut-total-lbl').textContent = `${A.total} total`;
    document.getElementById('donut-wrap').innerHTML = donutSvg(A.counts, A.total);
    document.getElementById('donut-legend').innerHTML = defs.map((s, i) => `<div><i style="background:${s.color}"></i>${s.label}<b>${A.counts[i]}</b></div>`).join('');

    // Conversion Funnel (zero means 0% bar width — never misleading!)
    const ev = A.submitted;
    const intPlusOffer = A.interviews + A.offers;
    const fnRows = [
      ['Applied', A.submitted, ev > 0 ? 100 : 0],
      ['Interview', intPlusOffer, ev > 0 ? Math.round((intPlusOffer / ev) * 100) : 0],
      ['Offer', A.offers, ev > 0 ? Math.round((A.offers / ev) * 100) : 0]
    ];
    document.getElementById('fn-wrap').innerHTML = fnRows.map(f => `<div class="r"><span>${f[0]}</span><div class="t"><i style="--w:${f[2]}%"></i></div><small>${f[1]} · ${f[2]}%</small></div>`).join('');

    // 16-week Heatmap
    const now = Date.now();
    document.getElementById('heat-wrap').innerHTML = A.heatmap112.map((n, i) => {
      const dt = now - (111 - i) * DAY;
      const lvl = n ? `l${Math.min(4, n)}` : '';
      return `<i class="${lvl}" data-tip="${fd(dt)}: ${n} update${n === 1 ? '' : 's'}"></i>`;
    }).join('');

    // Needs Attention (clickable deep links to tracker.html?focus=id)
    const attUl = document.getElementById('att-list');
    if (A.needsAttention.length) {
      attUl.innerHTML = A.needsAttention.map(a => `
        <li tabindex="0" data-focus-app-id="${encodeURIComponent(a.id)}">
          <div class="ini">${esc(a.company.charAt(0).toUpperCase() || 'J')}</div>
          <div><b style="font-weight:500">${esc(a.title)}</b><div style="font-size:12.5px;color:var(--jxa-text-muted)">${esc(a.company)} · ${esc(a.portal)}</div></div>
          <em>${a.daysSinceUpdate}d since update · follow up</em>
        </li>
      `).join('');
    } else {
      attUl.innerHTML = `<li style="cursor:default;color:var(--jxa-text-muted);padding:18px 4px;">No stalled active applications (14d+). Everything is up to date.</li>`;
    }

    // Trigger card reveal animations
    document.querySelectorAll('#dash-grid .cd').forEach((c, idx) => {
      if (!hasAnimatedOnce) {
        c.classList.add('rev');
        c.style.animationDelay = `${Math.min(140, idx * 18)}ms`;
      }
      setTimeout(() => c.classList.add('in'), RM ? 0 : 20);
    });
    hasAnimatedOnce = true;
  }

  function renderReadiness(profile, state = 'ready') {
    const summarySub = document.getElementById('comp-sub');
    const summaryHint = document.getElementById('comp-hint');
    const summaryChk = document.getElementById('comp-checklist');
    const ringWrap = document.getElementById('ring-wrap');
    const prPill = document.getElementById('pr-status-pill');
    const prConsole = document.getElementById('pr-console');

    if (state === 'loading') {
      if (summarySub) summarySub.textContent = 'Loading...';
      if (prPill) prPill.textContent = 'Checking...';
      if (prConsole) prConsole.innerHTML = '<div style="color:#B8C7DB;">Loading profile readiness from Career Profile...</div>';
      return;
    }

    if (state === 'error' || !profile) {
      if (summarySub) summarySub.textContent = 'Unavailable';
      if (summaryHint) summaryHint.textContent = 'Could not load profile details right now.';
      if (ringWrap) ringWrap.innerHTML = ringSvg(0);
      if (summaryChk) summaryChk.innerHTML = '';
      if (prPill) prPill.textContent = 'Unavailable';
      if (prConsole) {
        prConsole.innerHTML = `
          <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
            <span>Profile readiness could not be verified due to a network or session error.</span>
            <button type="button" class="btn sm" data-jxa-reload-profile="1">Retry</button>
          </div>`;
      }
      return;
    }

    const R = window.JXA_ANALYTICS.computeProfileReadiness(profile);
    if (summarySub) summarySub.textContent = `${R.doneCount} of ${R.totalCount} done`;
    if (ringWrap) ringWrap.innerHTML = ringSvg(R.score);
    setTimeout(() => {
      const bar = document.getElementById('comp-bar');
      const pctEl = document.getElementById('comp-pct');
      if (bar) bar.style.strokeDashoffset = (Number(bar.dataset.c) * (1 - R.score / 100)).toFixed(2);
      if (pctEl) {
        if (RM) pctEl.textContent = `${R.score}%`;
        else countUp(pctEl, R.score, '%');
      }
    }, 60);

    if (summaryHint) {
      summaryHint.textContent = R.score === 100
        ? 'Your master profile is complete and ready for autofill and tailored resumes.'
        : 'Complete the remaining items below to reach 100% readiness.';
    }
    if (summaryChk) {
      summaryChk.innerHTML = R.items.map(it => `<div class="${it.done ? 'y' : ''}">${esc(it.label)}</div>`).join('');
    }

    if (prPill) {
      prPill.innerHTML = R.score === 100
        ? '<i style="background:#15BE53;"></i>100 / 100 Complete'
        : `<i style="background:#FF8A3D;animation:none;box-shadow:none;"></i>${R.missingItems.length} item${R.missingItems.length === 1 ? '' : 's'} left`;
    }

    if (prConsole) {
      if (R.score === 100) {
        prConsole.innerHTML = `
          <div class="pr-top">
            <div><div class="pr-score">100 / 100</div><div style="font-size:12px;color:#34D399;">All profile readiness checks complete</div></div>
            <a href="profile-setup.html" class="btn sm" style="background:rgba(255,255,255,0.14);">Review Profile</a>
          </div>
          <div class="pr-bar-track"><div class="pr-bar-fill" style="width:100%"></div></div>
          <div class="cons-row"><span style="color:#34D399;">&#10003;</span> Your Career Profile, resume, skills, and screening preferences are ready for portal autofill.</div>
        `;
      } else {
        const rows = R.missingItems.map((m, idx) => `
          <a href="${esc(m.href)}" class="pr-row" style="animation-delay:${idx * 60}ms;">
            <span><span style="color:#FF8A3D;margin-right:8px;">&bull;</span>${esc(m.missingText)}</span>
            <span class="pr-row-arrow">Complete &rarr;</span>
          </a>
        `).join('');
        prConsole.innerHTML = `
          <div class="pr-top">
            <div><div class="pr-score">${R.score} / 100</div><div style="font-size:12px;color:#B8C7DB;">Click any item below to jump straight to that profile field</div></div>
          </div>
          <div class="pr-bar-track"><div class="pr-bar-fill" id="pr-main-bar" style="width:0%"></div></div>
          <div class="pr-list">${rows}</div>
        `;
        requestAnimationFrame(() => {
          const b = document.getElementById('pr-main-bar');
          if (b) b.style.width = `${R.score}%`;
        });
      }
    }
  }

  function renderPlanUsage(sub) {
    const lbl = document.getElementById('usage-plan-lbl');
    const wrap = document.getElementById('um-wrap');
    if (!wrap) return;
    if (!sub) {
      if (lbl) lbl.textContent = 'Unavailable';
      wrap.innerHTML = '<div style="font-size:13px;color:var(--jxa-text-muted);">Usage information is currently unavailable.</div>';
      return;
    }
    const tier = String(sub.tier || 'free').toLowerCase() === 'pro' ? 'Pro' : 'Free';
    if (lbl) lbl.textContent = tier === 'Pro' ? 'Pro active' : 'Free, this period';
    const atsUsed = Number(sub.usage?.atsChecks ?? sub.atsUsed ?? 0);
    const atsLimit = tier === 'Pro' ? 'Unlimited' : Number(sub.limits?.atsChecks ?? 10);
    const resUsed = Number(sub.usage?.resumes ?? sub.resumeUsed ?? 0);
    const resLimit = tier === 'Pro' ? 'Unlimited' : Number(sub.limits?.resumes ?? 5);
    const clUsed = Number(sub.usage?.coverLetters ?? sub.clUsed ?? 0);
    const clLimit = tier === 'Pro' ? 'Unlimited' : Number(sub.limits?.coverLetters ?? 5);
    const draftsUsed = Number(sub.usage?.savedDrafts ?? 0);
    const draftsLimit = tier === 'Pro' ? 'Unlimited' : Number(sub.limits?.savedDrafts ?? 2);

    const rows = [
      ['ATS analyses', atsUsed, atsLimit],
      ['Resume PDFs', resUsed, resLimit],
      ['Cover letters', clUsed, clLimit],
      ['Saved drafts', draftsUsed, draftsLimit]
    ];
    wrap.innerHTML = rows.map(([name, used, lim]) => {
      if (lim === 'Unlimited') {
        return `<div class="r"><div><span>${name}</span><span class="inf">Unlimited</span></div></div>`;
      }
      const pct = Math.min(100, Math.round((used / Math.max(1, lim)) * 100));
      return `<div class="r"><div><span>${name}</span><b>${used} / ${lim}</b></div><div class="bar3"><i data-w="${pct}" style="width:${pct}%"></i></div></div>`;
    }).join('') + `<div class="r"><div><span>Autofill</span><span class="inf">Unlimited</span></div></div>`;
  }

  // Period Toggle (4w | 12w)
  document.querySelectorAll('#rg button').forEach(btn => {
    btn.addEventListener('click', () => {
      currentWeeks = Number(btn.dataset.k) || 12;
      document.querySelectorAll('#rg button').forEach(b => b.setAttribute('aria-pressed', b === btn ? 'true' : 'false'));
      renderDashboardAnalytics();
    });
  });

  // Add Application Modal
  const addModalEl = document.getElementById('add-modal');
  function openAddModal() {
    if (!addModalEl) return;
    addModalEl.classList.add('open');
    setTimeout(() => document.getElementById('m-role')?.focus(), 20);
  }
  function closeAddModal() {
    if (addModalEl) addModalEl.classList.remove('open');
  }
  window.closeAddModal = closeAddModal;
  document.getElementById('open-add-modal')?.addEventListener('click', openAddModal);
  addModalEl?.addEventListener('click', e => { if (e.target === addModalEl) closeAddModal(); });
  document.getElementById('add-app-form')?.addEventListener('submit', e => {
    e.preventDefault();
    const role = document.getElementById('m-role').value.trim();
    const company = document.getElementById('m-company').value.trim();
    if (!role || !company) return;
    addApplication({
      role,
      company,
      portal: document.getElementById('m-portal').value,
      status: document.getElementById('m-status').value,
      location: document.getElementById('m-location').value.trim(),
      url: document.getElementById('m-url').value.trim()
    });
    e.target.reset();
    closeAddModal();
    renderDashboardAnalytics();
    if (typeof showToast === 'function') showToast('Application added to tracker.', 'success');
  });

  // Profile & Data Loading
  async function hydrateProfile() {
    renderReadiness(null, 'loading');
    try {
      const state = typeof loadProfile === 'function' ? await loadProfile() : null;
      const profile = state && state.profile ? state.profile : (() => {
        try { return JSON.parse(localStorage.getItem('jxa_local_profile') || 'null'); } catch (_) { return null; }
      })();
      if (!profile) {
        profileFetchFailed = true;
        renderReadiness(null, 'error');
        setGreeting(null);
        return;
      }
      lastProfile = profile;
      profileFetchFailed = false;
      setGreeting(profile);
      renderReadiness(profile, 'ready');
    } catch (_) {
      profileFetchFailed = true;
      renderReadiness(null, 'error');
    }
  }
  window._jxaReloadProfile = hydrateProfile;

  // Initial Render
  setGreeting(null);
  renderDashboardAnalytics();
  hydrateProfile();

  if (typeof pullApplicationsFromServer === 'function') {
    pullApplicationsFromServer().then(() => renderDashboardAnalytics()).catch(() => {});
  }
  if (window._jxaSubscription) renderPlanUsage(window._jxaSubscription);
  document.addEventListener('jobxapply:subscription', e => renderPlanUsage(e.detail));
  document.addEventListener('jobxapply:tracker', () => renderDashboardAnalytics());
  document.addEventListener('jobxapply:profile', e => {
    const p = getCachedProfileState()?.profile;
    if (p) { lastProfile = p; setGreeting(p); renderReadiness(p, 'ready'); }
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      renderDashboardAnalytics();
      if (lastProfile && !profileFetchFailed) {
        try {
          const latest = JSON.parse(localStorage.getItem('jxa_local_profile') || 'null');
          if (latest) { lastProfile = latest; renderReadiness(latest, 'ready'); }
        } catch (_) {}
      }
    }
  });
  if (typeof connectSSE === 'function') connectSSE();

  // Announcement Banner
  if (typeof SYNC_API !== 'undefined') {
    fetch(`${SYNC_API}/admin/banner`).then(r => r.ok ? r.json() : null).then(d => {
      const banner = d?.banner;
      if (banner?.active && banner.text) {
        const b = document.getElementById('sys-broadcast-banner');
        const t = document.getElementById('sys-broadcast-text');
        if (!b || !t) return;
        const https = value => {
          try {
            const url = new URL(value);
            return url.protocol === 'https:' && !url.username && !url.password ? url.href : '';
          } catch (_) { return ''; }
        };
        t.textContent = banner.text;
        const image = document.getElementById('sys-broadcast-image');
        const src = https(banner.imageUrl);
        if (src && banner.imageAlt) {
          image.src = src;
          image.alt = banner.imageAlt;
          image.hidden = false;
        }
        const link = document.getElementById('sys-broadcast-link');
        const href = https(banner.linkUrl);
        if (href && banner.linkLabel) {
          link.href = href;
          link.textContent = banner.linkLabel;
          link.hidden = false;
        }
        b.style.display = 'flex';
      }
    }).catch(() => {});
  }
})();

document.addEventListener("DOMContentLoaded", function () {
  var dismiss = document.getElementById("btn-dismiss-broadcast");
  if (dismiss) dismiss.addEventListener("click", function () {
    var b = document.getElementById("sys-broadcast-banner");
    if (b) b.style.display = "none";
  });
  document.addEventListener("click", function (e) {
    if (e.target && e.target.closest && e.target.closest("[data-close-add-modal]")) { closeAddModal(); return; }
    var appLi = e.target && e.target.closest && e.target.closest("li[data-focus-app-id]");
    if (appLi) { window.location.href = "tracker.html?focus=" + appLi.dataset.focusAppId; return; }
    if (e.target && e.target.closest && e.target.closest("[data-jxa-reload-profile]")) { window._jxaReloadProfile(); }
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Enter") {
      var appLi = e.target && e.target.closest && e.target.closest("li[data-focus-app-id]");
      if (appLi) window.location.href = "tracker.html?focus=" + appLi.dataset.focusAppId;
    }
  });
});
