requireAuth();
renderNav(document.getElementById('main-nav'), 'tracker.html');

(function () {
  const esc = s => String(s || '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const MO = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const fd = ms => {
    if (!ms) return '—';
    const d = new Date(ms);
    return `${d.getDate()} ${MO[d.getMonth()]}`;
  };
  const safeHref = u => {
    try {
      const parsed = new URL(String(u || ''));
      return (parsed.protocol === 'http:' || parsed.protocol === 'https:') ? parsed.href : '';
    } catch (_) { return ''; }
  };

  let viewMode = localStorage.getItem('jxa_tracker_view_ref') || 't';
  if (!['t', 'k', 'a'].includes(viewMode)) viewMode = 't';

  const urlParams = new URLSearchParams(window.location.search);
  let focusedId = urlParams.get('focus') || '';

  // Tooltip
  const tip = document.getElementById('jxa-tip');
  document.addEventListener('mousemove', e => {
    const t = e.target.closest('[data-tip]');
    if (!t) { if (tip) tip.classList.remove('o'); return; }
    if (tip) {
      tip.textContent = t.dataset.tip;
      tip.classList.add('o');
      tip.style.left = Math.min(window.innerWidth - tip.offsetWidth - 8, e.clientX + 14) + 'px';
      tip.style.top = (e.clientY + 16) + 'px';
    }
  });
  document.addEventListener('mouseleave', () => tip && tip.classList.remove('o'));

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
    return `<svg viewBox="0 0 140 140" width="150" height="150" role="img" aria-label="Stage distribution"><circle cx="70" cy="70" r="${r}" fill="none" stroke="#F0F3F8" stroke-width="16"/>${segs}<text x="70" y="68" text-anchor="middle" font-size="26" fill="#0A2540" letter-spacing="-1">${total}</text><text x="70" y="85" text-anchor="middle" font-size="10.5" fill="#5F7089">applications</text></svg>`;
  }

  async function persistStatusChange(id, newStatus) {
    const apps = typeof loadApplications === 'function' ? loadApplications() : [];
    const idx = apps.findIndex(a => String(a.id) === String(id));
    if (idx === -1) return;
    const prevStatus = apps[idx].status;
    const prevUpdated = apps[idx].updatedAt;
    apps[idx].status = newStatus;
    apps[idx].updatedAt = new Date().toISOString();
    saveApplications(apps);
    renderTracker();

    const token = localStorage.getItem('jxa_token') || '';
    if (token && typeof SYNC_API !== 'undefined') {
      try {
        const res = await fetch(`${SYNC_API}/tracker`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
          body: JSON.stringify({ applications: apps })
        });
        if (!res.ok) throw new Error('Server rejected update');
        document.dispatchEvent(new CustomEvent('jobxapply:tracker', { detail: apps }));
      } catch (_) {
        // Rollback on server failure
        apps[idx].status = prevStatus;
        apps[idx].updatedAt = prevUpdated;
        saveApplications(apps);
        renderTracker();
        if (typeof showToast === 'function') showToast('Failed to update status on server. Reverted.', 'error');
      }
    }
  }

  function renderTracker() {
    const apps = typeof loadApplications === 'function' ? loadApplications() : [];
    const A = window.JXA_ANALYTICS.computeTrackerAnalytics(apps);
    const defs = window.JXA_ANALYTICS.STAGE_DEFS;

    document.getElementById('stat-total').textContent = A.total;
    document.getElementById('stat-active').textContent = A.active;
    document.getElementById('stat-interview').textContent = A.interviews;
    document.getElementById('stat-offer').textContent = A.offers;
    document.getElementById('stat-stalled').textContent = A.stalled;
    document.getElementById('stat-rate').textContent = `${A.responseRate}%`;

    const q = (document.getElementById('search-input').value || '').trim().toLowerCase();
    const f = document.getElementById('filter-status').value;
    const filtered = A.items.filter(item => {
      if (f === 'stalled' && !item.stalled) return false;
      else if (f && f !== 'stalled' && item.status !== f) return false;
      if (q && !`${item.title} ${item.company} ${item.portal}`.toLowerCase().includes(q)) return false;
      return true;
    }).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));

    const box = document.getElementById('tv');
    if (viewMode === 't') {
      const rowsHtml = filtered.map(item => {
        const sc = defs[item.groupIdx]?.color || '#635BFF';
        const url = safeHref(item.raw.url);
        const isFocus = focusedId && String(item.id) === String(focusedId);
        return `
          <tr class="${isFocus ? 'focused' : ''}" data-app-id="${esc(item.id)}">
            <td>
              <div class="co">
                <div class="ini">${esc(item.company.charAt(0).toUpperCase() || 'J')}</div>
                <div><b>${esc(item.title)}</b><span>${esc(item.company)}</span></div>
              </div>
            </td>
            <td>${esc(item.portal)}</td>
            <td><span class="stp" style="background:${sc}1F;color:${item.groupIdx === 0 ? '#5F7089' : sc}">${esc(item.status)}</span></td>
            <td>${fd(item.appliedAt)}</td>
            <td>${item.daysSinceUpdate !== null ? `${item.daysSinceUpdate}d ago` : '—'} ${item.stalled ? '<span class="stl">&bull; Stalled</span>' : ''}</td>
            <td style="text-align:right;">
              <div style="display:inline-flex;gap:6px;align-items:center;">
                ${url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer" class="row-act-btn">Link</a>` : ''}
                <button type="button" class="row-act-btn" data-edit-app="${esc(item.id)}">Edit</button>
                <button type="button" class="row-act-btn" style="color:#B4234F;" data-remove-app="${esc(item.id)}">Delete</button>
              </div>
            </td>
          </tr>`;
      }).join('');
      box.innerHTML = `
        <div class="cd" style="padding:6px 6px">
          <div style="overflow-x:auto">
            <table class="tbl">
              <thead><tr><th>ROLE</th><th>PORTAL</th><th>STAGE</th><th>APPLIED</th><th>LAST UPDATE</th><th style="text-align:right;">ACTIONS</th></tr></thead>
              <tbody id="apps-body">${rowsHtml || '<tr><td colspan="6" style="color:var(--jxa-text-muted);padding:32px;text-align:center;">No applications found. Click "Add application" to log your first role.</td></tr>'}</tbody>
            </table>
          </div>
        </div>`;
    } else if (viewMode === 'k') {
      box.innerHTML = `<div class="kbn" id="kanban-container">${defs.map((s, c) => {
        const colItems = filtered.filter(item => item.groupIdx === c);
        return `
          <div class="col" data-c="${c}" data-stage="${s.key}" style="--ac:${s.color}">
            <h4>${s.label}<span>${colItems.length}</span></h4>
            ${colItems.map(item => `
              <div class="jc" draggable="true" data-id="${esc(item.id)}">
                <div class="jc-top">
                  <div class="ini">${esc(item.company.charAt(0).toUpperCase() || 'J')}</div>
                  <div style="min-width:0;flex:1;">
                    <b style="font-weight:500;display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(item.title)}</b>
                    <small>${esc(item.company)} · ${esc(item.portal)}</small>
                  </div>
                </div>
                <select class="jc-move" aria-label="Move ${esc(item.title)} to stage" data-move-stage="${esc(item.id)}">
                  <option value="saved" ${item.status === 'saved' ? 'selected' : ''}>Saved</option>
                  <option value="prepared" ${item.status === 'prepared' ? 'selected' : ''}>Prepared</option>
                  <option value="autofilled" ${item.status === 'autofilled' ? 'selected' : ''}>Autofilled</option>
                  <option value="applied" ${item.status === 'applied' ? 'selected' : ''}>Applied</option>
                  <option value="screening" ${item.status === 'screening' ? 'selected' : ''}>Screening</option>
                  <option value="interview" ${item.status === 'interview' ? 'selected' : ''}>Interview</option>
                  <option value="offer" ${item.status === 'offer' ? 'selected' : ''}>Offer</option>
                  <option value="rejected" ${item.status === 'rejected' ? 'selected' : ''}>Rejected</option>
                  <option value="withdrawn" ${item.status === 'withdrawn' ? 'selected' : ''}>Withdrawn</option>
                </select>
              </div>
            `).join('')}
          </div>`;
      }).join('')}</div>`;

      box.querySelectorAll('.jc').forEach(card => {
        card.addEventListener('dragstart', e => {
          card.classList.add('dg');
          e.dataTransfer.setData('text/plain', card.dataset.id);
        });
        card.addEventListener('dragend', () => card.classList.remove('dg'));
      });
      box.querySelectorAll('.col').forEach(col => {
        col.addEventListener('dragover', e => { e.preventDefault(); col.classList.add('ov'); });
        col.addEventListener('dragleave', () => col.classList.remove('ov'));
        col.addEventListener('drop', e => {
          e.preventDefault();
          col.classList.remove('ov');
          const id = e.dataTransfer.getData('text/plain');
          const destStage = col.dataset.stage;
          if (id && destStage) persistStatusChange(id, destStage);
        });
      });
    } else {
      const ev = A.submitted;
      const intPlusOffer = A.interviews + A.offers;
      const fnRows = [
        ['Applied', A.submitted, ev > 0 ? 100 : 0],
        ['Interview', intPlusOffer, ev > 0 ? Math.round((intPlusOffer / ev) * 100) : 0],
        ['Offer', A.offers, ev > 0 ? Math.round((A.offers / ev) * 100) : 0]
      ];
      const maxSent = Math.max(...A.portalMetrics.map(p => p.sent), 1);
      const roiHtml = A.portalMetrics.length
        ? A.portalMetrics.map(p => `<div class="r"><span>${esc(p.portal)}</span><div class="t"><i style="--w:${Math.round((p.sent / maxSent) * 100)}%"></i></div><small>${p.sent} sent · ${p.rate}%</small></div>`).join('')
        : '<div style="font-size:13px;color:var(--jxa-text-muted);">No submitted applications yet to calculate portal response rates.</div>';

      box.innerHTML = `
        <div class="jxa-g" id="analytics-container">
          <div class="cd s6 in">
            <div class="ch"><h3>Funnel</h3><span>${A.submitted} sent</span></div>
            <div class="fn">${fnRows.map(f => `<div class="r"><span>${f[0]}</span><div class="t"><i style="--w:${f[2]}%"></i></div><small>${f[1]} · ${f[2]}%</small></div>`).join('')}</div>
          </div>
          <div class="cd s6 in">
            <div class="ch"><h3>Stage distribution</h3><span>${A.total} total</span></div>
            <div style="display:flex;align-items:center;gap:20px;flex-wrap:wrap">
              ${donutSvg(A.counts, A.total)}
              <div class="lg" style="flex:1;min-width:130px">${defs.map((s, i) => `<div><i style="background:${s.color}"></i>${s.label}<b>${A.counts[i]}</b></div>`).join('')}</div>
            </div>
          </div>
          <div class="cd s12 in">
            <div class="ch"><h3>Portal return on effort</h3><span>submitted count &amp; response rate</span></div>
            <div class="roi">${roiHtml}</div>
          </div>
        </div>`;
    }

    if (focusedId && viewMode === 't') {
      const targetRow = box.querySelector(`tr[data-app-id="${CSS.escape(focusedId)}"]`);
      if (targetRow) targetRow.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  window._jxaMoveStage = (id, status) => persistStatusChange(id, status);

  // Modal Handlers
  const modalEl = document.getElementById('app-modal');
  function openAddModal() {
    document.getElementById('modal-title').textContent = 'Add application';
    document.getElementById('app-form').reset();
    document.getElementById('f-id').value = '';
    document.getElementById('f-date').value = new Date().toISOString().slice(0, 10);
    modalEl.classList.add('open');
    setTimeout(() => document.getElementById('f-role')?.focus(), 20);
  }
  window.openEditModal = function (id) {
    const apps = typeof loadApplications === 'function' ? loadApplications() : [];
    const app = apps.find(a => String(a.id) === String(id));
    if (!app) return;
    document.getElementById('modal-title').textContent = 'Edit application';
    document.getElementById('f-id').value = app.id;
    document.getElementById('f-role').value = app.role || app.title || '';
    document.getElementById('f-company').value = app.company || '';
    document.getElementById('f-portal').value = app.portal || 'LinkedIn';
    document.getElementById('f-status').value = String(app.status || 'applied').toLowerCase();
    document.getElementById('f-location').value = app.location || '';
    document.getElementById('f-salary').value = app.salary || '';
    document.getElementById('f-date').value = app.date || '';
    document.getElementById('f-followUp').value = app.followUp || '';
    document.getElementById('f-url').value = app.url || '';
    document.getElementById('f-notes').value = app.notes || '';
    modalEl.classList.add('open');
  };
  window.closeAppModal = () => modalEl.classList.remove('open');
  window.removeApp = id => {
    if (typeof deleteApplication === 'function') deleteApplication(id);
    renderTracker();
  };

  modalEl.addEventListener('click', e => { if (e.target === modalEl) closeAppModal(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeAppModal(); });
  document.getElementById('open-add-btn').addEventListener('click', openAddModal);

  document.getElementById('app-form').addEventListener('submit', e => {
    e.preventDefault();
    const id = document.getElementById('f-id').value;
    const payload = {
      role: document.getElementById('f-role').value.trim(),
      company: document.getElementById('f-company').value.trim(),
      portal: document.getElementById('f-portal').value,
      status: document.getElementById('f-status').value,
      location: document.getElementById('f-location').value.trim(),
      salary: document.getElementById('f-salary').value.trim(),
      date: document.getElementById('f-date').value || new Date().toISOString().slice(0, 10),
      followUp: document.getElementById('f-followUp').value,
      url: document.getElementById('f-url').value.trim(),
      notes: document.getElementById('f-notes').value.trim(),
      updatedAt: new Date().toISOString()
    };
    if (!payload.role || !payload.company) return;

    if (id) {
      const apps = loadApplications();
      const idx = apps.findIndex(a => String(a.id) === String(id));
      if (idx !== -1) {
        apps[idx] = { ...apps[idx], ...payload };
        saveApplications(apps);
        if (typeof syncApplications === 'function') syncApplications(apps).catch(() => {});
      }
    } else if (typeof addApplication === 'function') {
      addApplication(payload);
    }
    closeAppModal();
    renderTracker();
  });

  // Safe CSV Export (Formula Injection Protected)
  function csvCell(val) {
    let s = String(val ?? '').replace(/\r?\n/g, ' ');
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return `"${s.replace(/"/g, '""')}"`;
  }
  function exportTrackerCsv() {
    const apps = typeof loadApplications === 'function' ? loadApplications() : [];
    if (!apps.length) {
      if (typeof showToast === 'function') showToast('No applications to export.', 'info');
      return;
    }
    const header = ['Role', 'Company', 'Portal', 'Stage', 'Location', 'Salary', 'Applied Date', 'Follow-up', 'URL', 'Notes'];
    const lines = [header.map(csvCell).join(',')];
    apps.forEach(a => {
      lines.push([a.role || a.title, a.company, a.portal, a.status, a.location, a.salary, a.date, a.followUp, a.url, a.notes].map(csvCell).join(','));
    });
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `jobxapply-applications-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  document.getElementById('exp-csv-btn').addEventListener('click', exportTrackerCsv);

  // Controls
  document.getElementById('search-input').addEventListener('input', renderTracker);
  document.getElementById('filter-status').addEventListener('change', renderTracker);
  document.querySelectorAll('#vw button').forEach(btn => {
    btn.setAttribute('aria-pressed', btn.dataset.v === viewMode ? 'true' : 'false');
    btn.addEventListener('click', () => {
      viewMode = btn.dataset.v;
      localStorage.setItem('jxa_tracker_view_ref', viewMode);
      document.querySelectorAll('#vw button').forEach(b => b.setAttribute('aria-pressed', b === btn ? 'true' : 'false'));
      renderTracker();
    });
  });

  renderTracker();
  if (typeof pullApplicationsFromServer === 'function') {
    pullApplicationsFromServer().then(() => renderTracker()).catch(() => {});
  }
  document.addEventListener('jobxapply:tracker', renderTracker);
  if (window.location.hash === '#new') openAddModal();
  if (urlParams.get('export') === 'csv') setTimeout(exportTrackerCsv, 150);
  if (typeof connectSSE === 'function') connectSSE();
})();

document.addEventListener("DOMContentLoaded", function () {
  document.addEventListener("click", function (e) {
    if (e.target && e.target.closest && e.target.closest("[data-close-app-modal]")) { closeAppModal(); return; }
    var ed = e.target && e.target.closest && e.target.closest("[data-edit-app]");
    if (ed) { openEditModal(ed.dataset.editApp); return; }
    var rm = e.target && e.target.closest && e.target.closest("[data-remove-app]");
    if (rm) removeApp(rm.dataset.removeApp);
  });
  document.addEventListener("change", function (e) {
    var mv = e.target && e.target.closest && e.target.closest("[data-move-stage]");
    if (mv) window._jxaMoveStage(mv.dataset.moveStage, mv.value);
  });
});
