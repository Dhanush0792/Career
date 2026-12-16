requireAuth();
renderNav(document.getElementById('main-nav'), 'extension-setup.html');

const consoleBox = document.getElementById('console');

function addLog(text, cls = '') {
  const line = document.createElement('div');
  line.className = 'console-line ' + cls;
  line.textContent = text;
  consoleBox.appendChild(line);
  consoleBox.scrollTop = consoleBox.scrollHeight;
}

const BROWSER_SVGS = {
  edge: `<svg viewBox="0 0 24 24" width="32" height="32" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M21.5 14.5C21.5 19.19 17.69 23 13 23C8.31 23 4.5 19.19 4.5 14.5C4.5 14.17 4.52 13.84 4.55 13.52C5.66 14.95 7.4 15.87 9.36 15.87C13.04 15.87 16.06 12.84 16.06 9.16C16.06 7.73 15.59 6.41 14.8 5.34C18.74 6.67 21.5 10.26 21.5 14.5Z" fill="#0078D4"/>
    <path d="M14.8 5.34C13.83 4.06 12.32 3.22 10.62 3.22C7.7 3.22 5.22 5.38 4.64 8.26C4.59 8.49 4.56 8.73 4.55 8.97C4.55 8.97 4.5 9.06 4.5 9.16C4.5 9.96 4.63 10.73 4.87 11.45C5.28 10.38 5.97 9.44 6.88 8.72C8.24 7.67 9.92 7.06 11.76 7.06C12.84 7.06 13.87 7.29 14.8 7.7C14.8 7.7 14.8 5.34 14.8 5.34Z" fill="#00A4EF"/>
    <path d="M9.36 15.87C7.4 15.87 5.66 14.95 4.55 13.52C4.52 13.84 4.5 14.17 4.5 14.5C4.5 14.5 4.5 14.5 4.5 14.5C2.56 14.5 1 12.94 1 11C1 9.74 1.67 8.63 2.67 8L2.68 7.99C3.3 7.62 4.02 7.4 4.8 7.4C4.8 7.4 4.84 7.4 4.87 7.4C4.63 8.17 4.5 8.98 4.5 9.81C4.5 9.93 4.51 10.05 4.52 10.17C5.24 10.17 5.86 10.59 6.18 11.19C6.72 11.08 7.27 11.03 7.83 11.03C9.44 11.03 10.93 11.54 12.12 12.41C10.82 13.16 9.84 14.4 9.47 15.86C9.43 15.87 9.4 15.87 9.36 15.87Z" fill="#50E6FF"/>
  </svg>`,
  chrome: `<svg viewBox="0 0 24 24" width="32" height="32" xmlns="http://www.w3.org/2000/svg">
    <circle cx="12" cy="12" r="4.5" fill="white"/>
    <path d="M12 7.5A4.5 4.5 0 0 1 16.5 12H22A10 10 0 0 0 2.24 7.5Z" fill="#EA4335"/>
    <path d="M7.5 12A4.5 4.5 0 0 1 12 7.5L9.12 2.68A10 10 0 0 0 2 17Z" fill="#34A853"/>
    <path d="M12 16.5A4.5 4.5 0 0 1 7.5 12L2 17A10 10 0 0 0 21.76 16.5Z" fill="#FBBC05"/>
    <circle cx="12" cy="12" r="3.5" fill="white"/>
  </svg>`,
  brave: `<svg viewBox="0 0 24 24" width="32" height="32" xmlns="http://www.w3.org/2000/svg">
    <path d="M12 2L3 6v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V6l-9-4zm0 2.18l7 3.11v4.71c0 4.5-3.08 8.7-7 9.82-3.92-1.12-7-5.32-7-9.82V7.29l7-3.11z" fill="#FB542B"/>
    <path d="M12 6.5l-4 3v3.5l4 4 4-4V9.5l-4-3z" fill="#FF7654"/>
  </svg>`,
  opera: `<svg viewBox="0 0 24 24" width="32" height="32" xmlns="http://www.w3.org/2000/svg">
    <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 17.5c-3.04 0-5.5-3.36-5.5-7.5S8.96 4.5 12 4.5s5.5 3.36 5.5 7.5-2.46 7.5-5.5 7.5z" fill="#FF1B2D"/>
  </svg>`,
  perplexity: `<svg viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="#635BFF" stroke-width="2" xmlns="http://www.w3.org/2000/svg">
    <path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"/>
  </svg>`,
  firefox: `<svg viewBox="0 0 24 24" width="32" height="32" xmlns="http://www.w3.org/2000/svg">
    <circle cx="12" cy="12" r="10" fill="#FF9500"/>
    <path d="M12 2C8.13 2 4.83 4.11 3.07 7.2C4.43 5.88 6.49 5 8.5 5C10.5 5 12.5 6 14 8C15.5 6 17.5 5 19.5 5C18 3.2 15.1 2 12 2Z" fill="#FF0039"/>
    <circle cx="12" cy="12" r="5" fill="#FF9500"/>
    <circle cx="12" cy="12" r="3" fill="#FFB900"/>
  </svg>`,
  generic: `<svg viewBox="0 0 24 24" width="32" height="32" fill="none" xmlns="http://www.w3.org/2000/svg">
    <circle cx="12" cy="12" r="10" stroke="#94A3B8" stroke-width="1.5"/>
    <path d="M12 2a10 10 0 0 0 0 20M12 2a10 10 0 0 1 0 20M2 12h20M12 2C9.5 5 8 8.5 8 12s1.5 7 4 10M12 2c2.5 3 4 6.5 4 10s-1.5 7-4 10" stroke="#635BFF" stroke-width="1.5"/>
  </svg>`
};

// Browser Detection
function detectBrowser() {
  const ua = navigator.userAgent;
  const iconEl  = document.getElementById('browser-icon');
  const nameEl  = document.getElementById('browser-name');
  const subEl   = document.getElementById('browser-sub');
  const btnLabel = document.getElementById('add-btn-label');

  let browser = 'Chrome';
  let svgKey = 'chrome';
  let tabKey = 'chrome';
  let compatible = true;
  let sub = 'Chromium-based - Full support';

  const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
  const isBrave = Boolean(navigator.brave && typeof navigator.brave.isBrave === 'function');

  if (isMobile) {
    browser = 'Mobile Browser (Desktop Required)'; svgKey = 'generic'; tabKey = 'edge'; compatible = false;
    sub = 'Use a desktop Chromium browser to install the extension.';
  } else if (isBrave) {
    browser = 'Brave'; svgKey = 'brave'; tabKey = 'brave'; sub = 'Chromium-based — Manual ZIP install supported';
  } else if (/OPR\/|Opera\//.test(ua)) {
    browser = 'Opera'; svgKey = 'opera'; tabKey = 'opera'; sub = 'Chromium-based — Manual ZIP install supported';
  } else if (/Edg\//.test(ua)) {
    browser = 'Microsoft Edge'; svgKey = 'edge'; tabKey = 'edge'; sub = 'Chromium-based — manual ZIP installation';
  } else if (/Arc\//.test(ua)) {
    browser = 'Arc Browser'; svgKey = 'perplexity'; tabKey = 'perplexity'; sub = 'Chromium-based — Manual ZIP install supported';
  } else if (/Perplexity/i.test(ua) || /Comet/i.test(ua)) {
    browser = 'Perplexity Comet'; svgKey = 'perplexity'; tabKey = 'perplexity'; sub = 'Chromium-based — Manual ZIP install supported';
  } else if (/Vivaldi\//.test(ua)) {
    browser = 'Vivaldi'; svgKey = 'perplexity'; tabKey = 'perplexity'; sub = 'Chromium-based — Manual ZIP install supported';
  } else if (/Firefox\//.test(ua)) {
    browser = 'Mozilla Firefox'; svgKey = 'firefox'; tabKey = 'chrome'; compatible = false; sub = 'The available extension package requires a desktop Chromium browser';
  } else if (/Chrome\//.test(ua)) {
    browser = 'Google Chrome'; svgKey = 'chrome'; tabKey = 'chrome'; sub = 'Manual ZIP install supported (Chrome Web Store planned after Edge launch)';
  } else if (/Safari\//.test(ua) && !/Chrome/.test(ua)) {
    browser = 'Safari'; svgKey = 'generic'; compatible = false;
    sub = 'Use desktop Microsoft Edge, Chrome, or Brave to install this extension.';
  } else {
    browser = 'Chromium Browser'; svgKey = 'generic'; sub = 'Chromium compatibility enabled.';
  }

  switchBrowserTab(tabKey);

  if (iconEl) iconEl.innerHTML = BROWSER_SVGS[svgKey] || BROWSER_SVGS.generic;
  if (nameEl) nameEl.textContent = browser.toUpperCase();
  if (subEl)  subEl.textContent = sub;
  if (btnLabel) btnLabel.textContent = `ADD TO ${browser.split(' ').pop()}`.toUpperCase();

  addLog(`[DETECT] Browser identified: ${browser}.`, 'info');
  if (!compatible) {
    addLog(`[WARN] ${browser} has limited extension support. Chrome or Brave recommended.`, 'warn');
    const btn = document.getElementById('add-to-browser-btn');
    if (btn) btn.style.opacity = '.5';
  }

  return browser;
}
detectBrowser();

// Add to Browser button (Modal approach)
function handleAddToBrowser() {
  const ua = navigator.userAgent;
  let managerUrl = 'chrome://extensions';
  let browserName = 'Chrome';

  const isBrave = Boolean(navigator.brave && typeof navigator.brave.isBrave === 'function');

  if (isBrave) {
    managerUrl = 'brave://extensions';
    browserName = 'Brave';
  } else if (/OPR\/|Opera\//.test(ua)) {
    managerUrl = 'opera://extensions';
    browserName = 'Opera';
  } else if (/Edg\//.test(ua)) {
    managerUrl = 'edge://extensions';
    browserName = 'Edge';
  } else if (/Firefox\//.test(ua)) {
    showToast('Use a desktop Chromium browser for this extension package.', 'error');
    return;
  } else if (/Arc\//.test(ua)) {
    managerUrl = 'arc://extensions';
    browserName = 'Arc';
  } else if (/Perplexity|Comet/i.test(ua)) {
    managerUrl = 'chrome://extensions';
    browserName = 'Perplexity Comet';
  }

  const copyUrl = (url) => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(url).catch(() => fallbackCopy(url));
    } else {
      fallbackCopy(url);
    }
  };
  const fallbackCopy = (url) => {
    const el = document.createElement('textarea');
    el.value = url; document.body.appendChild(el); el.select();
    document.execCommand('copy'); document.body.removeChild(el);
  };

  copyUrl(managerUrl);
  downloadExtension();

  const overlay = document.createElement('div');
  overlay.style.cssText = 'position:fixed;inset:0;background:rgba(10,37,64,0.45);backdrop-filter:blur(6px);z-index:9999;display:flex;align-items:center;justify-content:center;padding:20px;';
  overlay.innerHTML = `
    <div style="background:#FFFFFF;border:1px solid #E3E8EE;border-radius:20px;padding:28px;max-width:480px;width:100%;font-family:'Geist',system-ui,sans-serif;box-shadow:0 24px 48px -12px rgba(10,37,64,0.2);">
      <div style="font-size:18px;font-weight:700;color:#0A2540;margin-bottom:4px;">Install in ${browserName}</div>
      <div style="font-size:13px;color:#5F7089;margin-bottom:20px;">Follow these steps — takes about 30 seconds</div>
      <div style="display:flex;flex-direction:column;gap:12px;margin-bottom:22px;">
        <div style="display:flex;gap:12px;align-items:flex-start;">
          <div style="width:24px;height:24px;border-radius:50%;background:#635BFF;color:white;font-size:12px;font-weight:700;display:flex;align-items:center;justify-content:center;flex-shrink:0;">1</div>
          <div><div style="color:#0A2540;font-size:13px;font-weight:600;margin-bottom:2px;">Extract the ZIP file</div><div style="color:#5F7089;font-size:12px;">Unzip the downloaded file to a folder you'll remember (e.g. Desktop/jobxapply-ext).</div></div>
        </div>
        <div style="display:flex;gap:12px;align-items:flex-start;">
          <div style="width:24px;height:24px;border-radius:50%;background:#635BFF;color:white;font-size:12px;font-weight:700;display:flex;align-items:center;justify-content:center;flex-shrink:0;">2</div>
          <div><div style="color:#0A2540;font-size:13px;font-weight:600;margin-bottom:2px;">Open Extensions Manager</div><div style="color:#5F7089;font-size:12px;">Open a new tab and paste this address:</div><div style="background:#F4F2FF;border:1px solid #DCD7FE;border-radius:8px;padding:6px 10px;margin-top:6px;font-family:'Geist Mono',monospace;font-size:12px;color:#635BFF;user-select:all;">${managerUrl}</div><div style="font-size:11px;color:#15BE53;font-weight:600;margin-top:4px;">Copied to your clipboard</div></div>
        </div>
        <div style="display:flex;gap:12px;align-items:flex-start;">
          <div style="width:24px;height:24px;border-radius:50%;background:#635BFF;color:white;font-size:12px;font-weight:700;display:flex;align-items:center;justify-content:center;flex-shrink:0;">3</div>
          <div><div style="color:#0A2540;font-size:13px;font-weight:600;margin-bottom:2px;">Enable Developer Mode</div><div style="color:#5F7089;font-size:12px;">Toggle "Developer mode" in the extensions page.</div></div>
        </div>
        <div style="display:flex;gap:12px;align-items:flex-start;">
          <div style="width:24px;height:24px;border-radius:50%;background:#15BE53;color:#FFFFFF;font-size:12px;font-weight:700;display:flex;align-items:center;justify-content:center;flex-shrink:0;">4</div>
          <div><div style="color:#15803D;font-size:13px;font-weight:600;margin-bottom:2px;">Load Unpacked</div><div style="color:#5F7089;font-size:12px;">Click "Load unpacked" and select the <strong style="color:#0A2540">extracted folder</strong> (containing manifest.json).</div></div>
        </div>
      </div>
      <button data-close-fixed-modal="1" style="width:100%;padding:12px;background:#635BFF;border:none;border-radius:12px;color:#FFFFFF;font-family:'Geist',system-ui,sans-serif;font-size:13.5px;font-weight:600;cursor:pointer;">Got It — Opening Downloads</button>
    </div>
  `;
  document.body.appendChild(overlay);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove(); });

  addLog(`[ACTION] Copied '${managerUrl}' to clipboard. Install modal shown.`, 'success');
}

// Download Extension
function downloadExtension() {
  if (!localStorage.getItem('jxa_token')) {
    window.location.href = 'auth.html?redirect=extension-setup.html#signup';
    return;
  }
  addLog('[DOWNLOAD] Fetching extension package...', 'info');

  const staticUrl = 'jobxapply-extension.zip';
  const apiFallbackUrl = `${SYNC_API}/extension/download`;

  fetch(staticUrl, { method: 'HEAD' })
    .then(res => {
      if (res.ok) {
        window.location.href = staticUrl;
        addLog('[DOWNLOAD] Extension package downloaded successfully from CDN.', 'success');
        showToast('Extension downloaded! Extract the ZIP and load into your browser.', 'success');
      } else {
        throw new Error('Static asset unavailable');
      }
    })
    .catch(() => {
      fetch(apiFallbackUrl, { method: 'HEAD' })
        .then(res => {
          if (res.ok) {
            window.location.href = apiFallbackUrl;
            addLog('[DOWNLOAD] Extension package downloaded from sync server.', 'success');
            showToast('Extension downloaded! Extract the ZIP and load into your browser.', 'success');
          } else {
            throw new Error('Sync server returned ' + res.status);
          }
        })
        .catch(() => {
          addLog('[DOWNLOAD] Unable to reach download server. Please check your connection and retry.', 'warn');
          showToast('Download temporarily unavailable. Please retry in a moment.', 'error');
        });
    });
}

// Browser Tab Switcher
function switchBrowserTab(browser) {
  document.querySelectorAll('.btab').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('.btab-panel').forEach(p => p.classList.remove('active'));
  const tab = document.querySelector(`.btab[data-browser="${browser}"]`);
  const panel = document.getElementById(`panel-${browser}`);
  if (tab) tab.classList.add('active');
  if (panel) panel.classList.add('active');
}

// Pairing Code
let codeValue = '';
let expiryTimer = null;
let expirySeconds = 300;

async function generateCode() {
  const token = localStorage.getItem('jxa_token');
  if (!token) return showToast('Sign in with Google to generate a pairing code.', 'error');
  const button = document.getElementById('btn-regenerate-code');
  if (button.disabled) return;
  button.disabled = true;
  clearInterval(expiryTimer);
  codeValue = '';
  document.getElementById('pairing-code').textContent = 'Generating…';
  document.getElementById('code-expiry').textContent = '';
  try {
    const response = await fetch(`${SYNC_API}/extension/pairing/issue`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(15000)
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Could not generate a code.');
    codeValue = result.code;
    document.getElementById('pairing-code').textContent = codeValue;
    const update = () => {
      expirySeconds = Math.max(0, Math.ceil((result.expiresAt - Date.now()) / 1000));
      updateExpiryDisplay();
      if (!expirySeconds) {
        clearInterval(expiryTimer);
        codeValue = '';
        document.getElementById('pairing-code').textContent = 'Expired';
      }
    };
    update();
    expiryTimer = setInterval(update, 1000);
  } catch (error) {
    document.getElementById('pairing-code').textContent = 'Unavailable';
    showToast(error.message, 'error');
  } finally {
    button.disabled = false;
  }
}

function updateExpiryDisplay() {
  const m = Math.floor(expirySeconds / 60);
  const s = expirySeconds % 60;
  document.getElementById('code-expiry').textContent = `Expires in ${m}:${String(s).padStart(2,'0')}`;
}

function regenerateCode() {
  generateCode();
}

function copyCode() {
  if (!codeValue) return;
  navigator.clipboard?.writeText(codeValue).then(() => {
    const btn = document.getElementById('copy-btn');
    btn.textContent = 'Copied!';
    setTimeout(() => btn.textContent = 'Copy Code', 2000);
    addLog('[COPY] Code copied to clipboard.', 'success');
  }).catch(() => {
    showToast('Copy failed - select the code manually.', 'error');
  });
}



function setExtStatus(connected) {
  const badge = document.getElementById('ext-status-badge');
  const text  = document.getElementById('ext-status-text');
  const dot   = badge.querySelector('.ext-dot');
  if (connected) {
    badge.className = 'ext-status connected';
    text.textContent = 'EXTENSION DETECTED';
    dot.classList.add('pulse');
  } else {
    badge.className = 'ext-status disconnected';
    text.textContent = 'NOT CONNECTED';
    dot.classList.remove('pulse');
  }
}

// Check real extension presence via ping/pong handshake
let extensionDetected = false;

window.addEventListener('jobxapply:pongExtension', (e) => {
  extensionDetected = true;
  setExtStatus(true);
  addLog('[DETECT] Browser extension responded to the presence check.', 'success');
});

function pingExtension() {
  window.dispatchEvent(new CustomEvent('jobxapply:pingExtension'));
}

pingExtension();
setTimeout(pingExtension, 600);
setTimeout(pingExtension, 200);

setExtStatus(false);

document.addEventListener("DOMContentLoaded", function () {
  document.addEventListener("click", function (e) {
    if (e.target && e.target.closest && e.target.closest("[data-download-ext]")) { downloadExtension(); return; }
    var btab = e.target && e.target.closest && e.target.closest(".btab[data-browser]");
    if (btab) { switchBrowserTab(btab.dataset.browser); return; }
    if (e.target && e.target.closest && e.target.closest("#btn-regenerate-code")) { regenerateCode(); return; }
    if (e.target && e.target.closest && e.target.closest("#copy-btn")) { copyCode(); return; }
    var cm = e.target && e.target.closest && e.target.closest("[data-close-fixed-modal]");
    if (cm) {
      var wrap = cm.closest("div[style*=fixed]");
      if (wrap) wrap.remove();
    }
  });
});
