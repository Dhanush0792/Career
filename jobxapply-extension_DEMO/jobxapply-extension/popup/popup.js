// Popup logic: two tabs. "Autofill" scans and fills the active tab; "Profile" edits the saved profile.
const PROFILE_FIELDS = [
  ['fullName', 'Full name', 'text'], ['email', 'Email', 'email'], ['phone', 'Phone', 'tel'],
  ['location', 'City or location', 'text'], ['education', 'Highest degree', 'text'],
  ['college', 'College or university', 'text'], ['role', 'Current role', 'text'],
  ['experience', 'Years of experience', 'text'], ['skills', 'Skills', 'text'],
  ['linkedin', 'LinkedIn URL', 'url'], ['github', 'GitHub URL', 'url'],
];
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let tab = null, profile = {}, saveTimer;

function showTab(name) {
  document.querySelectorAll('.tabs button').forEach((b) => b.setAttribute('aria-selected', b.dataset.t === name));
  $('#fill').hidden = name !== 'fill';
  $('#profile').hidden = name !== 'profile';
}

function renderRows(rows) {
  const label = { fill: 'FILL', filled: 'FILLED', review: 'REVIEW', skip: 'SKIP' };
  $('#rows').innerHTML = rows.map((r) =>
    '<li><span>' + esc(r.label) + '<small>' + esc(r.key ? 'profile.' + r.key : '') + (r.note ? (r.key ? ' · ' : '') + esc(r.note) : '') + '</small></span><em class="b ' + r.status + '">' + label[r.status] + '</em></li>'
  ).join('');
}
function count(rows, s) { return rows.filter((r) => r.status === s).length; }

async function scan() {
  const rows = await JXRun.scan(tab.id);
  $('#stat').innerHTML = rows.length
    ? 'Found <b>' + rows.length + '</b> field' + (rows.length === 1 ? '' : 's') + ': <b>' + count(rows, 'fill') + '</b> ready, <b>' + count(rows, 'review') + '</b> need review.'
    : 'No form fields found on this page.';
  renderRows(rows);
  $('#go').disabled = !rows.length;
}

async function autofill() {
  $('#go').disabled = true;
  const rows = await JXRun.fill(tab.id);
  $('#stat').innerHTML = '<b>' + count(rows, 'filled') + '</b> filled, <b>' + count(rows, 'review') + '</b> need review, <b>' + count(rows, 'skip') + '</b> skipped.';
  renderRows(rows);
  $('#go').textContent = 'Run again';
  $('#go').disabled = false;
}

function buildProfileForm() {
  $('#pf').innerHTML = PROFILE_FIELDS.map(([k, l, t]) =>
    '<label>' + l + '<input name="' + k + '" type="' + t + '" value="' + esc(profile[k] || '') + '"></label>').join('');
}
function bindProfileForm() {
  $('#pf').addEventListener('input', (e) => {
    profile[e.target.name] = e.target.value;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => { await JXRun.saveProfile(profile); $('#saved').textContent = 'Saved on this device'; }, 300);
  });
}

async function loadResume() {
  const r = await JXRun.getResume();
  $('#rname').textContent = r ? 'Resume: ' + r.name + ' (' + Math.round(r.size / 1024) + ' KB)' : 'No resume saved';
  $('#rdel').hidden = !r;
}
function bindResume() {
  $('#rfile').onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    if (f.size > 4 * 1024 * 1024) { $('#rname').textContent = 'That file is over 4 MB'; return; }
    const data = await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.onerror = rej; fr.readAsDataURL(f); });
    await JXRun.saveResume({ name: f.name, type: f.type, size: f.size, data });
    await loadResume();
    if (tab && /^https?:/.test(tab.url || '')) scan().catch(() => {});
  };
  $('#rdel').onclick = async () => { await JXRun.clearResume(); await loadResume(); if (tab && /^https?:/.test(tab.url || '')) scan().catch(() => {}); };
}

async function init() {
  document.querySelectorAll('.tabs button').forEach((b) => (b.onclick = () => showTab(b.dataset.t)));
  profile = await JXRun.getProfile();
  buildProfileForm();
  bindProfileForm();
  bindResume();
  await loadResume();
  $('#clear').onclick = async () => {
    if (!confirm('Remove your saved profile from this browser?')) return;
    profile = {}; await JXRun.saveProfile({}); await JXRun.clearResume(); await loadResume(); buildProfileForm(); $('#saved').textContent = 'Cleared';
  };
  if (!Object.values(profile).some(Boolean)) showTab('profile');

  [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const ok = tab && /^https?:/.test(tab.url || '');
  $('#site').textContent = ok ? new URL(tab.url).hostname : '';
  if (!ok) { $('#stat').textContent = 'JobXApply cannot read this page. Open a job application page and try again.'; $('#go').disabled = true; return; }
  $('#go').onclick = autofill;
  try { await scan(); } catch (e) { $('#stat').textContent = 'Could not scan this page.'; $('#go').disabled = true; }
}
init();
