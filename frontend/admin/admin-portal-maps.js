renderAdminNav('portal-maps.html');
let mapsData = { version: 2, portals: [] };
let activePortalId = 0;

verifyAdminAccess(() => {
  loadMaps();
  loadExtensionPolicy();
});

async function loadMaps() {
  try {
    const res = await adminFetch('/maps');
    if (!res.ok) throw new Error('Failed to load maps');
    const rawData = await res.json();
    const portals = Object.keys(rawData.maps || {}).map(name => {
      let tier = 2;
      if (['LinkedIn', 'Naukri', 'Indeed', 'Wellfound'].includes(name)) tier = 1;
      let pattern = name.toLowerCase();
      if (name === 'LinkedIn') pattern = 'linkedin\\.com/jobs';
      else if (name === 'Naukri') pattern = 'naukri\\.com';
      else if (name === 'Indeed') pattern = 'indeed\\.com';
      else if (name === 'Wellfound') pattern = 'wellfound\\.com';
      const fields = {};
      Object.keys(rawData.maps[name]).forEach(k => { fields[k] = { selector: rawData.maps[name][k] }; });
      return { name, tier, urlPattern: pattern, fields };
    });
    mapsData = { version: rawData.version || 2, portals };
    document.getElementById('maps-ver-badge').textContent = 'v' + mapsData.version;

    const t1 = portals.filter(p => p.tier === 1).length;
    const t2 = portals.filter(p => p.tier !== 1).length;
    AdminCharts.donut('chart-portal-tiers', [
      { label: 'Tier 1 Dedicated', value: t1, color: '#635BFF' },
      { label: 'Tier 2 ATS / Generic', value: t2, color: '#15BE53' }
    ], { centerValue: String(portals.length), centerLabel: 'Portals' });

    renderPortalList();
    if (portals.length) selectPortal(0);
  } catch (e) {
    showToast(e.message, 'error');
  }
}

function renderPortalList() {
  const list = document.getElementById('portal-list');
  list.innerHTML = mapsData.portals.map((p, idx) => `
    <button type="button" data-select-portal="${idx}"
      style="display:flex;justify-content:space-between;align-items:center;width:100%;padding:9px 12px;border-radius:10px;border:1px solid ${idx === activePortalId ? '#635BFF' : 'transparent'};background:${idx === activePortalId ? '#EDEBFF' : 'transparent'};color:${idx === activePortalId ? '#635BFF' : '#0A2540'};font-weight:${idx === activePortalId ? '600' : '500'};font-size:13.5px;cursor:pointer;text-align:left;">
      <span>${escHtml(p.name)}</span>
      <span class="badge ${p.tier === 1 ? 'badge-ind' : 'badge-ok'}">T${p.tier}</span>
    </button>
  `).join('');
}

function selectPortal(idx) {
  activePortalId = idx;
  renderPortalList();
  const p = mapsData.portals[idx];
  if (!p) return;
  const rows = Object.keys(p.fields || {}).map(k => `
    <tr>
      <td><input type="text" class="input" value="${escHtml(k)}" style="font-family:var(--m);font-size:12px;"></td>
      <td><input type="text" class="input" value="${escHtml(p.fields[k].selector)}" style="font-family:var(--m);font-size:12px;"></td>
    </tr>
  `).join('');

  document.getElementById('editor-main').innerHTML = `
    <div class="card-head">
      <div>
        <h2 class="card-title">${escHtml(p.name)} Selector Map</h2>
        <div class="card-sub">Pattern: <code>${escHtml(p.urlPattern)}</code></div>
      </div>
      <button type="button" class="btn btn-secondary btn-sm" data-pm-action="addFieldRow">+ Add Field</button>
    </div>
    <div class="table-wrap" style="margin-bottom:16px;">
      <table>
        <thead><tr><th>Canonical Field</th><th>CSS Selector</th></tr></thead>
        <tbody id="fields-tbody">${rows}</tbody>
      </table>
    </div>
    <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
      <input type="text" id="test-url" class="input" placeholder="Test URL against pattern (e.g. https://www.linkedin.com/jobs/...)" style="flex:1;min-width:220px;">
      <button type="button" class="btn btn-secondary btn-sm" data-pm-action="testUrl">Test Regex</button>
    </div>
    <div id="log-console" style="margin-top:10px;font-family:var(--m);font-size:12px;color:var(--mut);"></div>
  `;
}

function addFieldRow() {
  const tbody = document.getElementById('fields-tbody');
  if (!tbody) return;
  const tr = document.createElement('tr');
  tr.innerHTML = `<td><input type="text" class="input" placeholder="fieldKey" style="font-family:var(--m);font-size:12px;"></td><td><input type="text" class="input" placeholder="input[name='...']" style="font-family:var(--m);font-size:12px;"></td>`;
  tbody.appendChild(tr);
}

function testUrl() {
  const url = document.getElementById('test-url').value.trim();
  const log = document.getElementById('log-console');
  const p = mapsData.portals[activePortalId];
  if (!url || !p) return;
  try {
    const ok = new RegExp(p.urlPattern).test(url);
    log.style.color = ok ? '#059669' : '#D97706';
    log.textContent = ok ? `MATCH: Pattern ${p.urlPattern} matched (Tier ${p.tier}).` : `NO MATCH: ${p.urlPattern} did not match.`;
  } catch (e) {
    log.style.color = '#DC2626';
    log.textContent = 'Invalid regex pattern.';
  }
}

async function saveMaps() {
  const tbody = document.getElementById('fields-tbody');
  if (tbody && mapsData.portals[activePortalId]) {
    const newFields = {};
    tbody.querySelectorAll('tr').forEach(row => {
      const inputs = row.querySelectorAll('input');
      const k = inputs[0].value.trim();
      const sel = inputs[1].value.trim();
      if (k && sel) newFields[k] = { selector: sel };
    });
    mapsData.portals[activePortalId].fields = newFields;
  }
  const updatedMaps = {};
  mapsData.portals.forEach(p => {
    updatedMaps[p.name] = {};
    Object.keys(p.fields).forEach(k => { updatedMaps[p.name][k] = p.fields[k].selector; });
  });
  try {
    const res = await adminFetch('/maps', {
      method: 'POST',
      body: JSON.stringify({ version: (mapsData.version || 2) + 1, maps: updatedMaps })
    });
    if (res.ok) {
      mapsData.version = (mapsData.version || 2) + 1;
      document.getElementById('maps-ver-badge').textContent = 'v' + mapsData.version;
      showToast('Portal maps saved successfully', 'success');
    } else showToast('Failed to save maps', 'error');
  } catch (e) { showToast(e.message, 'error'); }
}

async function loadExtensionPolicy() {
  try {
    const res = await adminFetch('/admin/extension');
    if (res.ok) {
      const data = await res.json();
      const pol = data.policy || data;
      if (pol.minVersion) document.getElementById('ext-min-ver').value = pol.minVersion;
      if (pol.latestVersion) document.getElementById('ext-latest-ver').value = pol.latestVersion;
      if (typeof pol.enabled === 'boolean') document.getElementById('ext-enabled').checked = pol.enabled;
    }
  } catch (_) {}
}

async function saveExtensionPolicy() {
  try {
    const res = await adminFetch('/admin/extension/policy', {
      method: 'POST',
      body: JSON.stringify({
        minVersion: document.getElementById('ext-min-ver').value.trim() || '1.0.0',
        latestVersion: document.getElementById('ext-latest-ver').value.trim() || '2.0.0',
        enabled: document.getElementById('ext-enabled').checked
      })
    });
    if (res.ok) showToast('Extension policy updated', 'success');
    else showToast('Failed to update extension policy', 'error');
  } catch (e) { showToast(e.message, 'error'); }
}

document.addEventListener("DOMContentLoaded", function () {
  var r = document.getElementById("btn-reload-maps");
  if (r) r.addEventListener("click", loadMaps);
  var p = document.getElementById("btn-publish-maps");
  if (p) p.addEventListener("click", saveMaps);
  var sp = document.getElementById("btn-save-ext-policy");
  if (sp) sp.addEventListener("click", saveExtensionPolicy);
  document.addEventListener("click", function (e) {
    var sel = e.target && e.target.closest && e.target.closest("[data-select-portal]");
    if (sel) { selectPortal(Number(sel.dataset.selectPortal)); return; }
    var act = e.target && e.target.closest && e.target.closest("[data-pm-action]");
    if (act) {
      if (act.dataset.pmAction === "addFieldRow") addFieldRow();
      else if (act.dataset.pmAction === "testUrl") testUrl();
    }
  });
});
