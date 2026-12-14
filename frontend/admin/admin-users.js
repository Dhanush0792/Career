renderAdminNav('users.html');
verifyAdminAccess(loadUsers);

let usersPage = 1;
let usersRequest;
let usersSearchTimer;

async function loadUsers(page = usersPage) {
  usersRequest?.abort();
  const request = new AbortController();
  usersRequest = request;
  const status = document.getElementById('users-page-status');
  const previous = document.getElementById('users-prev');
  const next = document.getElementById('users-next');
  const query = new URLSearchParams({
    page: String(page),
    q: document.getElementById('search-input').value.trim(),
    tier: document.getElementById('filter-tier').value,
    role: document.getElementById('filter-role').value,
    status: document.getElementById('filter-status').value
  });
  status.textContent = 'Loading accounts…';
  previous.disabled = next.disabled = true;
  try {
    const response = await adminFetch(`/admin/users?${query}`, {
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(12000)])
    });
    const data = await response.json();
    if (!response.ok || !data.ok) throw new Error('Accounts are unavailable.');
    if (usersRequest !== request) return;
    if (page > data.totalPages) return loadUsers(data.totalPages);
    usersPage = data.page;
    previous.disabled = usersPage <= 1;
    next.disabled = usersPage >= data.totalPages;
    status.textContent = `${fmtNum(data.total)} matching ${data.total === 1 ? "account" : "accounts"} · Page ${usersPage} of ${data.totalPages}`;
    const pro = data.counts?.pro;
    const suspended = data.counts?.suspended;
    document.getElementById('kpi-u-total').textContent = fmtNum(data.total);
    document.getElementById('kpi-u-pro').textContent = fmtNum(pro);
    document.getElementById('kpi-u-active').textContent = fmtNum(suspended == null ? null : data.total - suspended);
    document.getElementById('kpi-u-suspended').textContent = fmtNum(suspended);
    AdminCharts.donut('chart-users-donut', pro == null ? [] : [
      { label: 'Free Tier', value: data.total - pro, color: '#635BFF' },
      { label: 'Pro Pass', value: pro, color: '#15BE53' }
    ], { centerValue: fmtNum(data.total), centerLabel: 'Accounts' });
    renderTable(data.users || []);
  } catch {
    if (usersRequest !== request) return;
    status.textContent = 'Could not load accounts. Use Refresh to retry.';
    document.getElementById('users-tbody').innerHTML = '<tr><td colspan="6" class="empty-state">Accounts are unavailable.</td></tr>';
  }
}

function renderTable(users) {
  const tbody = document.getElementById('users-tbody');
  if (!users.length) {
    tbody.innerHTML = '<tr><td colspan="6" class="empty-state">No matching users found.</td></tr>';
    return;
  }
  tbody.innerHTML = users.map(u => {
    const isPaid = ['pro', 'paid', 'premium', 'operative', 'command'].includes(u.tier);
    const isSusp = u.status === 'suspended';
    return `
      <tr>
        <td>
          <div style="font-weight:600;color:var(--ink);">${escHtml(u.name || u.nameMasked || 'Unnamed User')}</div>
          <div style="font-family:var(--m);font-size:11.5px;color:var(--dim);">${escHtml(u.email || u.emailMasked || u.id)}</div>
        </td>
        <td><span class="badge ${isPaid ? 'badge-ok' : 'badge-ind'}">${isPaid ? 'PRO' : 'FREE'}</span></td>
        <td><span class="badge ${u.role === 'admin' ? 'badge-or' : 'badge-mut'}">${escHtml((u.role || 'user').toUpperCase())}</span></td>
        <td><span class="badge ${isSusp ? 'badge-rose' : 'badge-ok'}">${isSusp ? 'SUSPENDED' : 'ACTIVE'}</span></td>
        <td style="font-family:var(--m);font-size:12px;color:var(--dim);">${escHtml(timeSince(u.lastLoginAt || u.createdAt))}</td>
        <td>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" class="btn btn-secondary btn-sm" data-user-action="inspect" data-user-id="${escHtml(u.id)}">Inspect</button>
            <button type="button" class="btn btn-secondary btn-sm" data-user-action="revoke" data-user-id="${escHtml(u.id)}">Revoke</button>
            ${isSusp
              ? `<button type="button" class="btn btn-primary btn-sm" data-user-action="reinstate" data-user-id="${escHtml(u.id)}">Reinstate</button>`
              : `<button type="button" class="btn btn-danger btn-sm" data-user-action="suspend" data-user-id="${escHtml(u.id)}">Suspend</button>`}
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

document.getElementById('users-tbody').addEventListener('click', event => {
  const button = event.target.closest('[data-user-action]');
  if (!button) return;
  const actions = { inspect: inspectUserProfile, revoke: revokeUserSessions, suspend: suspendUser, reinstate: reinstateUser };
  actions[button.dataset.userAction]?.(button.dataset.userId);
});
document.getElementById('users-prev').onclick = () => loadUsers(usersPage - 1);
document.getElementById('users-next').onclick = () => loadUsers(usersPage + 1);
document.getElementById('search-input').addEventListener('input', () => {
  clearTimeout(usersSearchTimer);
  usersSearchTimer = setTimeout(() => loadUsers(1), 220);
});
for (const id of ['filter-tier', 'filter-role', 'filter-status']) {
  document.getElementById(id).addEventListener('change', () => loadUsers(1));
}

let drawerRequest;
async function inspectUserProfile(userId) {
  drawerRequest?.abort();
  const request = new AbortController();
  drawerRequest = request;
  const status = document.getElementById('drawerProfileStatus');
  const retry = document.getElementById('drawerRetryBtn');
  const revoke = document.getElementById('drawerRevokeBtn');
  const suspend = document.getElementById('drawerSuspendBtn');
  status.hidden = retry.hidden = true;
  revoke.disabled = suspend.disabled = true;
  for (const el of [retry, revoke, suspend]) el.onclick = null;
  document.getElementById('drawerAppsTitle').textContent = '03 // CONNECTION AND CONSENT';
  const backdrop = document.getElementById('userDrawerBackdrop');
  backdrop.classList.add('open');
  document.getElementById('drawerUserName').textContent = 'Loading profile...';
  document.getElementById('drawerUserId').textContent = `ID: ${userId}`;
  document.getElementById('drawerContactBox').innerHTML = 'Retrieving...';
  document.getElementById('drawerSummaryBox').innerHTML = 'Retrieving...';
  document.getElementById('drawerAppsList').innerHTML = 'Loading...';

  try {
    const res = await adminFetch(`/admin/users/${encodeURIComponent(userId)}/profile`, {
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(12000)])
    });
    if (!res.ok) throw new Error('Could not load user profile');
    const data = await res.json();
    if (drawerRequest !== request) return;
    const u = data.user || {};
    document.getElementById('drawerUserName').textContent = u.nameMasked || 'Account details';
    document.getElementById('drawerUserId').textContent = `ID: ${userId}`;
    document.getElementById('drawerContactBox').textContent = u.emailMasked || 'Masked email unavailable';
    document.getElementById('drawerSummaryBox').textContent = [u.role, u.tier, u.status].filter(Boolean).join(' · ') || 'Account status unavailable';
    document.getElementById('drawerAppsTitle').textContent = '03 // CONNECTION AND CONSENT';
    document.getElementById('drawerAppsList').textContent = [
      u.authMethod, u.extensionBrowser, u.extensionVersion,
      u.legal?.termsVersion ? `Terms v${u.legal.termsVersion}` : ""
    ].filter(Boolean).join(' · ') || 'Connection details unavailable';
    revoke.onclick = () => revokeUserSessions(userId, false);
    const suspBtn = suspend;
    revoke.disabled = suspend.disabled = false;
    if (u.status === 'suspended') {
      suspBtn.textContent = 'Reinstate';
      suspBtn.className = 'btn btn-primary btn-sm';
      suspBtn.onclick = () => { closeDrawer(); reinstateUser(userId); };
    } else {
      suspBtn.textContent = 'Suspend';
      suspBtn.className = 'btn btn-danger btn-sm';
      suspBtn.onclick = () => { closeDrawer(); suspendUser(userId); };
    }
  } catch {
    if (drawerRequest !== request) return;
    document.getElementById('drawerUserName').textContent = 'Profile unavailable';
    for (const id of ['drawerContactBox', 'drawerSummaryBox', 'drawerAppsList']) {
      document.getElementById(id).textContent = 'Unavailable';
    }
    status.hidden = retry.hidden = false;
    status.textContent = 'The backend did not return this profile. Try again.';
    retry.onclick = () => inspectUserProfile(userId);
  }
}

function closeDrawer(e) {
  if (e && e.target !== document.getElementById('userDrawerBackdrop')) return;
  drawerRequest?.abort();
  drawerRequest = null;
  document.getElementById('userDrawerBackdrop').classList.remove('open');
}

async function revokeUserSessions(userId, disconnectExtension = false) {
  if (!confirm('Revoke all active sessions for this user?')) return;
  try {
    const res = await adminFetch(`/admin/users/${encodeURIComponent(userId)}/revoke-sessions`, {
      method: 'POST',
      body: JSON.stringify({ disconnectExtension })
    });
    if (res.ok) showToast('Sessions revoked', 'success');
    else showToast((await res.json().catch(() => ({}))).error || 'Failed to revoke sessions', 'error');
  } catch (_) {
    showToast('Network error', 'error');
  }
}

async function suspendUser(userId) {
  if (!confirm('Suspend this user account?')) return;
  try {
    const res = await adminFetch(`/admin/users/${encodeURIComponent(userId)}/suspend`, { method: 'POST' });
    if (res.ok) { showToast('User suspended', 'info'); loadUsers(); }
    else showToast((await res.json().catch(() => ({}))).error || 'Failed to suspend user', 'error');
  } catch (_) { showToast('Network error', 'error'); }
}

async function reinstateUser(userId) {
  try {
    const res = await adminFetch(`/admin/users/${encodeURIComponent(userId)}/reinstate`, { method: 'POST' });
    if (res.ok) { showToast('User reinstated', 'success'); loadUsers(); }
    else showToast('Failed to reinstate user', 'error');
  } catch (_) { showToast('Network error', 'error'); }
}

async function exportUsersCSV() {
  try {
    const res = await adminFetch('/admin/exports?type=users&format=csv');
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `jobxapply_redacted_users_${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    showToast('Exported redacted user CSV (audit logged)', 'success');
  } catch (e) {
    showToast('Export failed: ' + e.message, 'error');
  }
}

document.addEventListener("DOMContentLoaded", function () {
  var exp = document.getElementById("btn-export-users-csv");
  if (exp) exp.addEventListener("click", exportUsersCSV);
  var ref = document.getElementById("btn-refresh-users");
  if (ref) ref.addEventListener("click", function () { loadUsers(); });
  var bd = document.getElementById("userDrawerBackdrop");
  if (bd) bd.addEventListener("click", closeDrawer);
  var card = document.getElementById("userDrawerCard");
  if (card) card.addEventListener("click", function (e) { e.stopPropagation(); });
  var cl = document.getElementById("btn-close-drawer");
  if (cl) cl.addEventListener("click", function () { closeDrawer(); });
});
