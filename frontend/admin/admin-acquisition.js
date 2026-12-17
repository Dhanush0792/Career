renderAdminNav('acquisition.html');
let lastData = null;
let acquisitionRequest;
let currentTrendGran = 'daily';

verifyAdminAccess(() => loadAcquisition());

function buildQueryParams() {
  const p = new URLSearchParams();
  p.set('range', document.getElementById('f-range').value);
  p.set('source', document.getElementById('f-source').value);
  p.set('subscription', document.getElementById('f-sub').value);
  const utm = document.getElementById('f-utm-source').value.trim();
  if (utm) p.set('utmSource', utm);
  return p.toString();
}

function renderTrends(trends) {
  const arr = (trends && trends[currentTrendGran]) || [];
  const pts = arr.map(t => ({ label: t.label || t.date || '', value: Number(t.registrations || t.count || 0) }));
  AdminCharts.areaTrend('chart-acq-trend', pts, { emptyText: 'No trend points for selected window' });
}

function renderAll(data) {
  lastData = data;
  const s = data.summary || {};
  const funnelArr = Array.isArray(data.funnel) ? data.funnel : [];
  const fCount = (stage) => (funnelArr.find(f => f.stage === stage) || {}).count || 0;
  const completedProfiles = s.completedProfiles ?? fCount('Profile Completed');
  const connectedExtensions = s.connectedExtensions ?? fCount('Extension Connected');
  const convPct = s.paidConversionPct ?? s.conversionRate ?? 0;
  document.getElementById('k-reg').textContent = fmtNum(s.totalRegistrations || 0);
  document.getElementById('k-prof').textContent = fmtNum(completedProfiles);
  document.getElementById('k-act').textContent = fmtNum(s.activatedUsers || 0);
  document.getElementById('k-ext').textContent = fmtNum(connectedExtensions);
  document.getElementById('k-conv').textContent = `${convPct}%`;
  document.getElementById('k-rev').textContent = `Net: ${fmtInr(s.netRevenueInr || 0)}`;

  AdminCharts.barChart('chart-acq-funnel', [
    { label: '01. Registrations', value: s.totalRegistrations || 0, color: '#635BFF' },
    { label: '02. Completed Profiles', value: completedProfiles, color: '#0284C7' },
    { label: '03. Activated Users', value: s.activatedUsers || 0, color: '#FF8A3D' },
    { label: '04. Extension Connected', value: connectedExtensions, color: '#8B5CF6' },
    { label: '05. Paying Users', value: s.payingUsers || 0, color: '#15BE53' }
  ]);

  const rows = data.rows || data.sources || [];
  AdminCharts.donut('chart-acq-pie', rows.slice(0, 6).map(r => ({
    label: r.label || r.source || 'Direct',
    value: Number(r.registrations || 0)
  })), { centerValue: fmtNum(s.totalRegistrations || 0), centerLabel: 'Signups' });

  renderTrends(data.trends);

  const tbody = document.getElementById('sources-tbody');
  tbody.innerHTML = rows.length ? rows.map(r => `
    <tr>
      <td><strong>${escHtml(r.label || r.source)}</strong> <span class="badge badge-mut">${escHtml(r.categoryLabel || 'Channel')}</span></td>
      <td>${fmtNum(r.registrations)}</td>
      <td>${r.sharePct || 0}%</td>
      <td>${fmtNum(r.completedProfiles)}</td>
      <td>${fmtNum(r.activatedUsers)}</td>
      <td>${fmtNum(r.connectedExtensions)}</td>
      <td>${r.proUsers || 0} / ${r.freeUsers || 0}</td>
      <td>${r.paidConversionPct ?? r.conversionRate ?? 0}%</td>
      <td style="color:#059669;font-weight:600;">${fmtInr(r.netRevenueInr || 0)}</td>
    </tr>
  `).join('') : '<tr><td colspan="9" class="empty-state">No acquisition sources recorded yet.</td></tr>';

  const camps = data.campaigns || [];
  document.getElementById('campaigns-wrap').innerHTML = camps.length ? `
    <table><thead><tr><th>UTM Source</th><th>UTM Campaign</th><th>Registrations</th><th>Paying Users</th><th>Gross Revenue</th></tr></thead>
    <tbody>${camps.map(cm => `<tr><td>${escHtml(cm.utmSource)}</td><td>${escHtml(cm.utmCampaign)}</td><td>${cm.registrations}</td><td>${cm.payingUsers}</td><td>${fmtInr(cm.grossRevenueInr)}</td></tr>`).join('')}</tbody></table>
  ` : '<div class="empty-state">No UTM campaign parameters recorded for this cohort.</div>';
}

async function loadAcquisition() {
  acquisitionRequest?.abort();
  const request = new AbortController();
  acquisitionRequest = request;
  const status = document.getElementById("acquisition-status");
  status.textContent = lastData ? "Refreshing analytics…" : "Loading analytics…";
  try {
    const endpoint = `/admin/acquisition?${buildQueryParams()}`;
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(12000)]);
    await adminSWR(endpoint, data => {
      if (acquisitionRequest === request) renderAll(data);
    }, { signal });
    if (acquisitionRequest === request) status.textContent = "Analytics are up to date.";
  } catch {
    if (acquisitionRequest !== request) return;
    status.textContent = lastData ? "Could not refresh. Showing the last results. Use Refresh to retry."
      : "Analytics are unavailable. Use Refresh to retry.";
  }
}

document.getElementById('btn-apply-filters').addEventListener('click', loadAcquisition);
document.getElementById('btn-refresh-acq').addEventListener('click', loadAcquisition);
document.getElementById('btn-reset-filters').addEventListener('click', () => {
  document.getElementById('f-range').value = '30d';
  document.getElementById('f-source').value = 'all';
  document.getElementById('f-sub').value = 'all';
  document.getElementById('f-utm-source').value = '';
  loadAcquisition();
});
document.querySelectorAll('.trend-tab').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.trend-tab').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    currentTrendGran = btn.dataset.gran;
    if (lastData) renderTrends(lastData.trends);
  });
});
document.getElementById('btn-export-csv').addEventListener('click', async () => {
  try {
    const res = await adminFetch(`/admin/exports?type=acquisition&format=csv&${buildQueryParams()}`);
    if (!res.ok) throw new Error('CSV export failed');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `jobxapply-acquisition-${Date.now()}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    showToast('Acquisition CSV downloaded', 'success');
  } catch (err) {
    showToast(err.message, 'error');
  }
});
