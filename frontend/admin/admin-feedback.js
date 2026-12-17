renderAdminNav('feedback.html');
const CAT_LABELS = {
  bug: 'Bug / Error',
  autofill_issue: 'Autofill Issue',
  payment_billing: 'Payment / Billing',
  ui_ux: 'UI / UX',
  account_sync: 'Account / Sync',
  feature_request: 'Feature Request',
  other: 'Other'
};

let currentFeedbacks = [];
let activeFeedbackId = null;

document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById('tab-' + btn.dataset.tab).classList.add('active');
  });
});

if (window.location.hash === '#reports') {
  document.querySelector('.tab-btn[data-tab="reports"]').click();
}

verifyAdminAccess(refreshAll);

function refreshAll() {
  loadFeedbacks();
  loadReports();
}

async function loadFeedbacks() {
  const p = new URLSearchParams();
  const cat = document.getElementById('f-category').value;
  const st = document.getElementById('f-status').value;
  const q = document.getElementById('f-q').value.trim();
  const shots = document.getElementById('f-shots').checked;
  if (cat !== 'all') p.set('category', cat);
  if (st !== 'all') p.set('status', st);
  if (q) p.set('q', q);
  if (shots) p.set('hasScreenshots', 'true');

  try {
    const endpoint = `/admin/feedback?${p.toString()}`;
    const renderFeedbackData = (data) => {
      currentFeedbacks = data.feedbacks || data.items || [];

      const newCount = currentFeedbacks.filter(f => f.status === 'new' || f.status === 'in_review').length;
      const resCount = currentFeedbacks.filter(f => f.status === 'resolved' || f.status === 'closed').length;
      document.getElementById('k-fb-total').textContent = fmtNum(currentFeedbacks.length);
      document.getElementById('k-fb-new').textContent = fmtNum(newCount);
      document.getElementById('k-fb-res').textContent = fmtNum(resCount);

      const catCounts = {};
      currentFeedbacks.forEach(f => {
        const k = CAT_LABELS[f.category] || f.category || 'Other';
        catCounts[k] = (catCounts[k] || 0) + 1;
      });
      AdminCharts.donut('chart-fb-cat', Object.entries(catCounts).map(([label, value]) => ({ label, value })), {
        centerValue: fmtNum(currentFeedbacks.length),
        centerLabel: 'Tickets'
      });

      const tbody = document.getElementById('fb-tbody');
      tbody.innerHTML = currentFeedbacks.length ? currentFeedbacks.map(fb => {
        const stCls = fb.status === 'resolved' || fb.status === 'closed' ? 'badge-ok' : (fb.status === 'in_review' ? 'badge-ind' : 'badge-or');
        return `<tr style="cursor:pointer;" data-fb-detail="${escHtml(fb.id)}">
          <td style="font-family:var(--m);font-size:11.5px;">${escHtml(fb.id)}</td>
          <td><strong>${escHtml(fb.reporterName || 'Anonymous')}</strong><br><span style="font-size:11.5px;color:var(--dim);">${escHtml(fb.reporterEmail || '')}</span></td>
          <td><span class="badge badge-mut">${escHtml(CAT_LABELS[fb.category] || fb.category)}</span></td>
          <td>${escHtml(fb.subject)}</td>
          <td><span class="badge ${stCls}">${escHtml((fb.status || 'new').toUpperCase())}</span></td>
          <td style="font-family:var(--m);font-size:11.5px;color:var(--dim);">${escHtml(timeSince(fb.createdAt))}</td>
        </tr>`;
      }).join('') : '<tr><td colspan="6" class="empty-state">No feedback tickets match your filters.</td></tr>';
    };
    if (typeof adminSWR === 'function') {
      await adminSWR(endpoint, renderFeedbackData);
    } else {
      const res = await adminFetch(endpoint);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to load feedback');
      renderFeedbackData(data);
    }
  } catch (e) {
    document.getElementById('fb-tbody').innerHTML = `<tr><td colspan="6" class="empty-state" style="color:var(--rose);">${escHtml(e.message)}</td></tr>`;
  }
}

function openDetail(id) {
  const fb = currentFeedbacks.find(x => x.id === id);
  if (!fb) return;
  activeFeedbackId = fb.id;
  document.getElementById('m-id').textContent = `${fb.id} • ${CAT_LABELS[fb.category] || fb.category}`;
  document.getElementById('m-subject').textContent = fb.subject;
  document.getElementById('m-message').textContent = fb.message;
  document.getElementById('m-status').value = fb.status || 'new';
  document.getElementById('m-notes').value = fb.adminNotes || '';
  document.getElementById('m-save-msg').textContent = '';

  document.getElementById('m-meta').innerHTML = `
    <div><strong>Reporter:</strong> ${escHtml(fb.reporterName || 'Anonymous')}</div>
    <div><strong>Email:</strong> ${escHtml(fb.reporterEmail || '—')}</div>
    <div><strong>User ID:</strong> ${escHtml(fb.userId || 'Guest')}</div>
    <div><strong>Submitted:</strong> ${escHtml(new Date(fb.createdAt).toLocaleString())}</div>
  `;

  const shotsWrap = document.getElementById('m-shots-wrap');
  const shotsEl = document.getElementById('m-shots');
  shotsEl.innerHTML = '';
  const SAFE_IMAGE_DATA_URL_RE = /^data:image\/(?:png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i;
  if (Array.isArray(fb.screenshots) && fb.screenshots.length > 0) {
    shotsWrap.style.display = 'block';
    fb.screenshots.forEach(s => {
      const rawUrl = String((s && s.dataUrl) || '').trim();
      const validatedUrl = SAFE_IMAGE_DATA_URL_RE.test(rawUrl) ? rawUrl : '';
      const shotName = String((s && s.name) || 'shot');
      const card = document.createElement('div');
      card.style.cssText = 'border:1px solid var(--hair);border-radius:10px;overflow:hidden;cursor:pointer;background:#fff;';
      if (validatedUrl) {
        const img = document.createElement('img');
        img.src = validatedUrl;
        img.alt = shotName;
        img.style.cssText = 'width:100%;height:80px;object-fit:cover;display:block;';
        card.appendChild(img);
        card.addEventListener('click', () => {
          document.getElementById('fb-lightbox-img').src = validatedUrl;
          document.getElementById('fb-lightbox').classList.add('open');
        });
      } else {
        const placeholder = document.createElement('div');
        placeholder.style.cssText = 'width:100%;height:80px;display:flex;align-items:center;justify-content:center;font-size:11px;color:var(--dim);background:#f8fafc;';
        placeholder.textContent = 'Invalid image blocked';
        card.appendChild(placeholder);
      }
      const caption = document.createElement('div');
      caption.style.cssText = 'padding:4px 6px;font-size:10px;font-family:var(--m);color:var(--dim);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;';
      caption.textContent = shotName;
      card.appendChild(caption);
      shotsEl.appendChild(card);
    });
  } else {
    shotsWrap.style.display = 'none';
  }
  document.getElementById('fb-modal').classList.add('open');
}

document.getElementById('m-close').addEventListener('click', () => document.getElementById('fb-modal').classList.remove('open'));
document.getElementById('m-save').addEventListener('click', async () => {
  if (!activeFeedbackId) return;
  const res = await adminFetch(`/admin/feedback/${encodeURIComponent(activeFeedbackId)}/update`, {
    method: 'POST',
    body: JSON.stringify({
      status: document.getElementById('m-status').value,
      adminNotes: document.getElementById('m-notes').value
    })
  });
  const msgEl = document.getElementById('m-save-msg');
  msgEl.style.color = res.ok ? '#059669' : '#DC2626';
  msgEl.textContent = res.ok ? 'Saved!' : 'Failed to save';
  if (res.ok) loadFeedbacks();
});

async function loadReports() {
  try {
    const res = await adminFetch('/reports');
    if (!res.ok) throw new Error('Failed to load reports');
    const data = await res.json();
    const reports = data.reports || [];
    document.getElementById('k-rep-pending').textContent = fmtNum(reports.filter(r => r.status !== 'resolved').length);
    const tbody = document.getElementById('reports-tbody');
    tbody.innerHTML = reports.length ? reports.map(r => {
      const isRes = r.status === 'resolved';
      return `<tr>
        <td><strong>${escHtml(r.portal)}</strong></td>
        <td style="font-family:var(--m);font-size:12px;">${escHtml(r.field)}</td>
        <td><code>${escHtml(r.selectorTried || 'N/A')}</code></td>
        <td style="font-family:var(--m);font-size:12px;color:var(--dim);">${escHtml(timeSince(r.submittedAt || r.submitted_at))}</td>
        <td><span class="badge ${isRes ? 'badge-ok' : 'badge-or'}">${isRes ? 'Resolved' : 'Pending'}</span></td>
        <td>${!isRes ? `<button type="button" class="btn btn-primary btn-sm" data-resolve-report="${escHtml(r.id)}">Mark Resolved</button>` : '<span style="color:var(--dim);font-size:12px;">Done</span>'}</td>
      </tr>`;
    }).join('') : '<tr><td colspan="6" class="empty-state">No portal field reports in queue.</td></tr>';
  } catch (_) {}
}

async function resolveReport(id) {
  const res = await adminFetch(`/admin/issues/${encodeURIComponent(id)}/resolve`, { method: 'POST' });
  if (res.ok) { showToast('Report marked resolved', 'success'); loadReports(); }
  else showToast('Failed to resolve report', 'error');
}

document.getElementById('btn-apply').addEventListener('click', loadFeedbacks);
document.getElementById('btn-reset').addEventListener('click', () => {
  document.getElementById('f-category').value = 'all';
  document.getElementById('f-status').value = 'all';
  document.getElementById('f-q').value = '';
  document.getElementById('f-shots').checked = false;
  loadFeedbacks();
});

document.addEventListener("DOMContentLoaded", function () {
  var ref = document.getElementById("btn-refresh-fb");
  if (ref) ref.addEventListener("click", refreshAll);
  var lb = document.getElementById("fb-lightbox");
  if (lb) lb.addEventListener("click", function () { lb.classList.remove("open"); });
  document.addEventListener("click", function (e) {
    var tr = e.target && e.target.closest && e.target.closest("tr[data-fb-detail]");
    if (tr) { openDetail(tr.dataset.fbDetail); return; }
    var resBtn = e.target && e.target.closest && e.target.closest("[data-resolve-report]");
    if (resBtn) resolveReport(resBtn.dataset.resolveReport);
  });
});
