renderAdminNav('system.html');

document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById('tab-' + btn.dataset.tab).classList.add('active');
  });
});

if (window.location.hash === '#audit') document.querySelector('.tab-btn[data-tab="audit"]').click();
if (window.location.hash === '#access') document.querySelector('.tab-btn[data-tab="access"]').click();

verifyAdminAccess(loadAllSystem);

function loadAllSystem() {
  loadSystemHealth();
  loadRateLimits();
  loadAuditLogs();
  loadAccessLogs();
}

async function loadSystemHealth() {
  try {
    const res = await adminFetch('/admin/system/health');
    if (!res.ok) return;
    const data = await res.json();
    document.getElementById('sys-node').textContent = data.nodeVersion || '--';
    document.getElementById('sys-platform').textContent = data.platform || '--';
    document.getElementById('sys-mem').textContent = (data.memory ? data.memory.heapUsedMb : '--') + ' MB';
    document.getElementById('sys-rss').textContent = 'RSS Total: ' + (data.memory ? data.memory.rssMb : '--') + ' MB';
    const up = data.uptimeSeconds || 0;
    document.getElementById('sys-uptime').textContent = `${Math.floor(up / 3600)}h ${Math.floor((up % 3600) / 60)}m ${up % 60}s`;
    document.getElementById('sys-sse').textContent = data.activeSseClients || 0;

    const errBox = document.getElementById('error-stream-box');
    const errors = data.recentErrors || [];
    errBox.innerHTML = errors.length ? errors.map(err => `
      <div style="background:#FEF2F2;border:1px solid #FECACA;padding:10px 12px;border-radius:10px;">
        <div style="display:flex;justify-content:space-between;color:#DC2626;font-weight:600;font-size:12px;">
          <span>${escHtml(err.route || 'SYSTEM')}</span>
          <span>STATUS ${escHtml(err.status || 500)}</span>
        </div>
        <div style="font-size:13px;margin-top:4px;">${escHtml(err.message || 'Unknown error')}</div>
      </div>
    `).join('') : '<div style="color:#059669;padding:12px;background:#ECFDF5;border:1px solid #A7F3D0;border-radius:10px;font-size:13px;">No active system errors recorded. Engine operational.</div>';
  } catch (_) {}
}

async function loadRateLimits() {
  try {
    const res = await adminFetch('/admin/rate-limits');
    const box = document.getElementById('rate-limits-box');
    if (!res.ok) { box.innerHTML = '<div class="empty-state">Rate-limit data unavailable.</div>'; return; }
    const data = await res.json();
    const blocks = data.blocks || data.limits || [];
    box.innerHTML = blocks.length ? blocks.map(b => `
      <div style="display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border:1px solid var(--hair);border-radius:10px;margin-bottom:8px;">
        <div><strong style="font-family:var(--m);font-size:12px;">${escHtml(b.key || b.ip || 'unknown')}</strong></div>
        <button type="button" class="btn btn-secondary btn-sm" data-unblock-key="${escHtml(b.key || b.ip)}">Unblock</button>
      </div>
    `).join('') : '<div class="empty-state">No active rate-limit blocks.</div>';
  } catch (_) {}
}

async function unblockRateLimit(payload) {
  const res = await adminFetch('/admin/rate-limits/unblock', { method: 'POST', body: JSON.stringify(payload) });
  if (res.ok) { showToast('Rate limit reset', 'success'); loadRateLimits(); }
  else showToast('Failed to reset rate limit', 'error');
}

async function loadAuditLogs() {
  const q = document.getElementById('audit-q').value.trim();
  try {
    const res = await adminFetch(`/admin/audit-logs?q=${encodeURIComponent(q)}`);
    const tbody = document.getElementById('audit-tbody');
    if (!res.ok) { tbody.innerHTML = '<tr><td colspan="5" class="empty-state">Unavailable</td></tr>'; return; }
    const data = await res.json();
    const logs = data.logs || [];
    tbody.innerHTML = logs.length ? logs.map(l => `
      <tr>
        <td style="font-family:var(--m);font-size:11.5px;color:var(--dim);">${escHtml(timeSince(l.timestamp || l.createdAt))}</td>
        <td>${escHtml(l.actorEmail || l.actor || 'admin')}</td>
        <td><span class="badge badge-ind">${escHtml(l.action || 'ACTION')}</span></td>
        <td style="font-family:var(--m);font-size:11.5px;">${escHtml(l.targetId || l.target || '—')}</td>
        <td style="font-size:12.5px;color:var(--mut);">${escHtml(l.reason || l.summary || JSON.stringify(l.details || ''))}</td>
      </tr>
    `).join('') : '<tr><td colspan="5" class="empty-state">No audit logs matched.</td></tr>';
  } catch (_) {}
}

async function loadAccessLogs() {
  try {
    const res = await adminFetch('/admin/access-log');
    const tbody = document.getElementById('access-tbody');
    if (!res.ok) { tbody.innerHTML = '<tr><td colspan="4" class="empty-state">Unavailable</td></tr>'; return; }
    const data = await res.json();
    const logs = data.logs || [];
    tbody.innerHTML = logs.length ? logs.slice(0, 50).map(l => `
      <tr>
        <td style="font-family:var(--m);font-size:11.5px;color:var(--dim);">${escHtml(timeSince(l.timestamp || l.ts))}</td>
        <td><span class="badge badge-mut">${escHtml(l.event || l.type || 'ACCESS')}</span></td>
        <td style="font-family:var(--m);font-size:11.5px;">${escHtml(l.ip || l.origin || '—')}</td>
        <td style="font-size:12.5px;color:var(--mut);">${escHtml(l.summary || l.detail || '')}</td>
      </tr>
    `).join('') : '<tr><td colspan="4" class="empty-state">No security access events recorded.</td></tr>';
  } catch (_) {}
}

async function exportOperationalCsv(type) {
  try {
    const res = await adminFetch(`/admin/exports?type=${encodeURIComponent(type)}&format=csv`);
    if (!res.ok) throw new Error('Export failed');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `jobxapply-${type}-${Date.now()}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    showToast('Audit CSV exported', 'success');
  } catch (e) { showToast(e.message, 'error'); }
}

document.addEventListener("DOMContentLoaded", function () {
  var exp = document.getElementById("btn-export-audit-csv");
  if (exp) exp.addEventListener("click", function () { exportOperationalCsv("audit"); });
  var ref = document.getElementById("btn-refresh-system");
  if (ref) ref.addEventListener("click", loadAllSystem);
  var flt = document.getElementById("btn-filter-audit");
  if (flt) flt.addEventListener("click", loadAuditLogs);
  document.addEventListener("click", function (e) {
    var b = e.target && e.target.closest && e.target.closest("[data-unblock-key]");
    if (b) unblockRateLimit({ key: b.dataset.unblockKey });
  });
});
