if (localStorage.getItem('jxa_token') && typeof renderNav === 'function') {
  const pubHd = document.getElementById('pub-hd');
  if (pubHd) pubHd.style.display = 'none';
  renderNav(document.getElementById('main-nav'), 'contact.html');
  document.querySelector('.support-main').classList.add('jxa-main');
}

const API_BASE = (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
  ? 'http://localhost:8787'
  : 'https://jobxapply-backend.onrender.com';

(function prefillUser() {
  try {
    const email = localStorage.getItem('jxa_user_email') || '';
    const name = localStorage.getItem('jxa_user_name') || '';
    if (email) document.getElementById('fb-email').value = email;
    if (name) document.getElementById('fb-name').value = name;
  } catch (e) {}
})();

document.querySelectorAll('#category-pills .cat-pill').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#category-pills .cat-pill').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById('fb-category').value = btn.dataset.cat;
  });
});

const MAX_FILES = 4;
const MAX_BYTES = 1.5 * 1024 * 1024;
const ALLOWED_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
let attachedScreenshots = [];

const dropzone = document.getElementById('fb-dropzone');
const fileInput = document.getElementById('fb-files');
const previewsEl = document.getElementById('fb-previews');
const statusEl = document.getElementById('form-status');

function renderPreviews() {
  previewsEl.innerHTML = '';
  attachedScreenshots.forEach((item, idx) => {
    const card = document.createElement('div');
    card.className = 'preview-item';
    const img = document.createElement('img');
    img.src = item.dataUrl;
    img.alt = item.name;
    const rm = document.createElement('button');
    rm.type = 'button';
    rm.className = 'preview-rm';
    rm.textContent = '×';
    rm.title = 'Remove screenshot';
    rm.addEventListener('click', () => {
      attachedScreenshots.splice(idx, 1);
      renderPreviews();
    });
    const meta = document.createElement('div');
    meta.className = 'preview-meta';
    meta.textContent = `${item.name} (${Math.round(item.sizeBytes / 1024)}KB)`;
    card.appendChild(img);
    card.appendChild(rm);
    card.appendChild(meta);
    previewsEl.appendChild(card);
  });
}

function handleFiles(fileList) {
  const files = Array.from(fileList || []);
  for (const f of files) {
    if (attachedScreenshots.length >= MAX_FILES) {
      statusEl.textContent = `Maximum ${MAX_FILES} screenshots allowed.`;
      statusEl.className = 'status-message warn';
      break;
    }
    if (!ALLOWED_TYPES.has(f.type)) {
      statusEl.textContent = `Unsupported file "${f.name}". Please upload PNG, JPG, or WebP images.`;
      statusEl.className = 'status-message warn';
      continue;
    }
    if (f.size > MAX_BYTES) {
      statusEl.textContent = `"${f.name}" exceeds the 1.5 MB limit.`;
      statusEl.className = 'status-message warn';
      continue;
    }
    const reader = new FileReader();
    reader.onload = () => {
      attachedScreenshots.push({
        name: f.name,
        mimeType: f.type,
        sizeBytes: f.size,
        dataUrl: String(reader.result || '')
      });
      renderPreviews();
    };
    reader.readAsDataURL(f);
  }
}

dropzone.addEventListener('click', () => fileInput.click());
dropzone.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInput.click(); }
});
dropzone.addEventListener('dragover', (e) => { e.preventDefault(); dropzone.classList.add('dragover'); });
dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
dropzone.addEventListener('drop', (e) => {
  e.preventDefault();
  dropzone.classList.remove('dragover');
  handleFiles(e.dataTransfer.files);
});
fileInput.addEventListener('change', () => {
  handleFiles(fileInput.files);
  fileInput.value = '';
});

document.getElementById('feedback-form').addEventListener('submit', async function(e) {
  e.preventDefault();
  const btn = document.getElementById('fb-submit-btn');
  const name = document.getElementById('fb-name').value.trim();
  const email = document.getElementById('fb-email').value.trim();
  const category = document.getElementById('fb-category').value;
  const subject = document.getElementById('fb-subject').value.trim();
  const message = document.getElementById('fb-message').value.trim();

  btn.textContent = 'Submitting...';
  btn.disabled = true;
  statusEl.className = 'status-message';

  try {
    const headers = { 'Content-Type': 'application/json' };
    const token = localStorage.getItem('jxa_token') || '';
    if (token) headers['Authorization'] = 'Bearer ' + token;

    const res = await fetch(API_BASE + '/api/feedback', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        reporterName: name,
        reporterEmail: email,
        category,
        subject,
        message,
        pageUrl: window.location.href,
        screenshots: attachedScreenshots,
        metadata: {
          tier: localStorage.getItem('jxa_tier') || 'free',
          userAgent: navigator.userAgent.slice(0, 180),
          viewport: `${window.innerWidth}x${window.innerHeight}`
        }
      })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) throw new Error(data.error || 'Submission failed');

    document.getElementById('fb-subject').value = '';
    document.getElementById('fb-message').value = '';
    attachedScreenshots = [];
    renderPreviews();
    statusEl.textContent = `Feedback submitted! Ticket ID: ${data.id}. Our team will review it shortly.`;
    statusEl.className = 'status-message success';
  } catch (err) {
    statusEl.innerHTML = `${err.message || 'Could not reach support server.'} You can also email us at <a href="mailto:missionhousehq@gmail.com" style="color:inherit;text-decoration:underline;">missionhousehq@gmail.com</a>.`;
    statusEl.className = 'status-message warn';
  } finally {
    btn.textContent = 'Submit Feedback';
    btn.disabled = false;
  }
});

async function requestPortal() {
  const name = document.getElementById('portal-name').value.trim();
  const url = document.getElementById('portal-url').value.trim();
  const status = document.getElementById('portal-status');

  if (!name || !url) {
    status.textContent = 'Please provide both the portal name and URL.';
    status.className = 'status-message warn';
    return;
  }

  status.textContent = 'Submitting request...';
  status.className = 'status-message success';

  try {
    const res = await fetch(API_BASE + '/api/report', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ portal: name, field: 'portal-request', selectorTried: url })
    });
    if (!res.ok) throw new Error('Request failed');
    document.getElementById('portal-name').value = '';
    document.getElementById('portal-url').value = '';
    status.textContent = 'Portal request logged. We will review it for a future extension update.';
    status.className = 'status-message success';
  } catch (err) {
    status.innerHTML = 'Unable to log request online. Please email the URL to <a href="mailto:missionhousehq@gmail.com" style="color:inherit;text-decoration:underline;">missionhousehq@gmail.com</a>.';
    status.className = 'status-message warn';
  }
}

document.addEventListener("DOMContentLoaded", function () {
  var btn = document.getElementById("btn-request-portal");
  if (btn) btn.addEventListener("click", requestPortal);
});
