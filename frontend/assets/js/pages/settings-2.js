if(typeof requireAuth === 'function') requireAuth();
if(typeof renderNav === 'function') renderNav(document.getElementById('main-nav'), 'settings.html');

function readPasscodeSession() {
  if (typeof getSessionPasscode === 'function') return getSessionPasscode();
  try { localStorage.removeItem('jxa_passcode'); } catch (_) {}
  try { return sessionStorage.getItem('jxa_passcode') || ''; } catch (_) { return ''; }
}

function writePasscodeSession(val) {
  if (typeof setSessionPasscode === 'function') return setSessionPasscode(val);
  try { localStorage.removeItem('jxa_passcode'); } catch (_) {}
  try {
    if (val) sessionStorage.setItem('jxa_passcode', val);
    else sessionStorage.removeItem('jxa_passcode');
  } catch (_) {}
}

function removePasscodeSession() {
  if (typeof clearSessionPasscode === 'function') clearSessionPasscode();
  else {
    try { localStorage.removeItem('jxa_passcode'); } catch (_) {}
    try { sessionStorage.removeItem('jxa_passcode'); } catch (_) {}
  }
}

function showToast(msg, type='success') {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const toast = document.createElement('div');
  toast.className = 'toast';
  const dot = document.createElement('span');
  dot.style.color = type === 'error' ? '#FF8A3D' : '#15BE53';
  dot.textContent = '•';
  toast.append(dot, document.createTextNode(' ' + String(msg == null ? '' : msg)));
  container.appendChild(toast);
  setTimeout(() => toast.remove(), 3000);
}

function updateQuotaBar(valId, barId, metric, defaultLimit) {
  const valEl = document.getElementById(valId);
  const barEl = document.getElementById(barId);
  if (!valEl || !barEl) return;

  if (!metric || metric.unlimited) {
    valEl.textContent = 'Unlimited';
    barEl.style.width = '100%';
    barEl.className = 'quota-bar-fill ok';
    return;
  }

  const used = Number(metric.used || 0);
  const limit = Number(metric.limit ?? defaultLimit ?? 1);
  const pct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  valEl.textContent = `${used} / ${limit}`;
  barEl.style.width = `${pct}%`;
  barEl.className = 'quota-bar-fill ' + (pct >= 85 ? 'or' : (pct >= 50 ? '' : 'ok'));
}

function renderSubscriptionCard(tierVal, subMeta) {
  const tier = String(tierVal || 'free').toLowerCase();
  const isPro = tier === 'pro' || tier === 'paid' || tier === 'premium';

  const nameEl = document.getElementById('sub-plan-name');
  const descEl = document.getElementById('sub-plan-desc');
  const badgeEl = document.getElementById('sub-plan-badge');
  const freeView = document.getElementById('sub-free-view');
  const proView = document.getElementById('sub-pro-view');

  if (isPro) {
    if (nameEl) nameEl.textContent = 'JobXApply Pro Plan';
    if (descEl) descEl.textContent = 'Full access to unlimited autofill, all supported portal maps, and PDF exports.';
    if (badgeEl) {
      badgeEl.textContent = 'PRO • ACTIVE';
      badgeEl.className = 'sub-badge pro';
    }
    if (freeView) freeView.style.display = 'none';
    if (proView) proView.style.display = 'block';

    updateQuotaBar('quota-autofills-val', 'quota-autofills-bar', { unlimited: true });
    updateQuotaBar('quota-resume-val', 'quota-resume-bar', { unlimited: true });
    updateQuotaBar('quota-cl-val', 'quota-cl-bar', { unlimited: true });
    updateQuotaBar('quota-tracker-val', 'quota-tracker-bar', { unlimited: true });

    const expiresAt = subMeta?.expiresAt ? Number(subMeta.expiresAt) : null;
    let daysLeft = typeof subMeta?.daysRemaining === 'number' ? subMeta.daysRemaining : null;
    if (expiresAt) {
      daysLeft = Math.max(0, Math.ceil((expiresAt - Date.now()) / 86400000));
    }

    const daysEl = document.getElementById('sub-days-left');
    const renewDateEl = document.getElementById('sub-renew-date');
    const barEl = document.getElementById('sub-renew-bar');
    const refEl = document.getElementById('sub-payment-ref');

    if (daysEl) {
      daysEl.textContent = daysLeft == null ? 'Expiry unavailable' : daysLeft === 1 ? '1 day remaining' : `${daysLeft} days remaining`;
      daysEl.style.color = daysLeft <= 5 ? '#FF8A3D' : '#15BE53';
    }
    if (renewDateEl) {
      renewDateEl.textContent = expiresAt
        ? `Expires on ${new Date(expiresAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`
        : 'Active Pro Membership';
    }
    if (barEl) {
      const pct = Math.min(100, Math.max(0, Math.round((daysLeft / 30) * 100)));
      barEl.style.width = `${pct}%`;
    }
    if (refEl) {
      refEl.textContent = subMeta?.lastPaymentId
        ? `Last Payment ID: ${subMeta.lastPaymentId}`
        : 'Verified Pro Access';
    }
  } else {
    if (nameEl) nameEl.textContent = 'JobXApply Free Plan';
    if (descEl) descEl.textContent = 'Basic autofill and application tracking are unlimited.';
    if (badgeEl) {
      badgeEl.textContent = 'FREE TIER';
      badgeEl.className = 'sub-badge free';
    }
    if (freeView) freeView.style.display = 'block';
    if (proView) proView.style.display = 'none';
  }
}

function triggerRazorpayUpgrade(btnEl) {
  if (typeof JobXApplyCheckout === 'undefined') {
    return showToast('Payment module not loaded.', 'error');
  }
  JobXApplyPaywall.show({
    title: btnEl?.id === 'btn-settings-renew' ? 'Extend Pro access' : 'Review your upgrade',
    message: 'Get full ATS results, all résumé templates and tailored exports.',
    onSuccess: (verifyData) => {
      renderSubscriptionCard('pro', verifyData.subscription);
      showToast('Payment verified. Your Pro access is active.');
    }
  });
}

function triggerPaymentRecovery(btnEl) {
  if (typeof JobXApplyCheckout === 'undefined') return;
  const origText = btnEl ? btnEl.textContent : '';
  if (btnEl) {
    btnEl.disabled = true;
    btnEl.textContent = 'Checking...';
  }
  JobXApplyCheckout.recoverPendingPayment(null, {
    onSuccess: (data) => {
      if (btnEl) { btnEl.disabled = false; btnEl.textContent = origText; }
      renderSubscriptionCard(data.tier, data.subscription);
      showToast('Payment recovered and Pro entitlement activated!');
    },
    onError: (msg) => {
      if (btnEl) { btnEl.disabled = false; btnEl.textContent = origText; }
      showToast(msg, 'error');
    }
  });
}

async function loadSettings() {
  const email = localStorage.getItem('jxa_user_email') || '';
  document.getElementById('disp-email').textContent = email || 'Authenticated User';
  document.getElementById('disp-passcode').textContent = '••••••••';

  let cachedTier = localStorage.getItem('jxa_tier') || 'free';
  let cachedSub = null;
  try {
    const rawSub = localStorage.getItem('jxa_subscription');
    if (rawSub) cachedSub = JSON.parse(rawSub);
    const rawState = localStorage.getItem('jxa_local_state');
    if (rawState) {
      const parsed = JSON.parse(rawState);
      if (parsed.tier) cachedTier = parsed.tier;
      if (parsed.subscription && !cachedSub) cachedSub = parsed.subscription;
    }
  } catch (e) {}
  renderSubscriptionCard(cachedTier, cachedSub);

  const upgradeBtn = document.getElementById('btn-settings-upgrade');
  if (upgradeBtn) upgradeBtn.addEventListener('click', () => triggerRazorpayUpgrade(upgradeBtn));
  const recoverBtn = document.getElementById('btn-settings-recover');
  if (recoverBtn) recoverBtn.addEventListener('click', () => triggerPaymentRecovery(recoverBtn));
  const renewBtn = document.getElementById('btn-settings-renew');
  if (renewBtn) renewBtn.addEventListener('click', () => triggerRazorpayUpgrade(renewBtn));

  try {
    const token = (typeof getEffectiveAuthToken === 'function' ? getEffectiveAuthToken() : '') || localStorage.getItem('jxa_token') || '';
    const apiBase = (typeof SYNC_API !== 'undefined' && SYNC_API) ? SYNC_API : '';
    if (token && apiBase) {
      const res = await fetch(`${apiBase}/subscription`, {
        headers: { 'Authorization': `Bearer ${token}` },
        cache: 'no-store'
      });
      if (res.ok) {
        const data = await res.json();
        const serverTier = data.tier || (data.subscription && data.subscription.tier) || 'free';
        localStorage.setItem('jxa_tier', serverTier);
        if (data.subscription) {
          localStorage.setItem('jxa_subscription', JSON.stringify(data.subscription));
        }
        renderSubscriptionCard(serverTier, data.subscription || cachedSub);
        renderUsageAndHistory(data);
        const dispSync = document.getElementById('disp-sync');
        if (dispSync) dispSync.textContent = 'Account service reachable';
      } else {
        const dispSync = document.getElementById('disp-sync');
        if (dispSync) dispSync.textContent = 'Account service unavailable';
      }
    }
  } catch (err) {
    const sync = document.getElementById('disp-sync');
    if (sync) sync.textContent = 'Account service unavailable';
    console.warn('Settings sync notice:', err);
  }
}

function renderUsageAndHistory(data) {
  const usageLine = document.getElementById('sub-free-usage-line');
  if (data && data.usage) {
    const u = data.usage;
    const af = u.autofills || {};
    const re = u.resumeExports || {};
    const ce = u.coverLetterExports || {};
    const tr = u.tracker || {};
    if (usageLine) {
      usageLine.textContent = `Autofills: ${af.unlimited !== false ? "Unlimited" : ((af.used || 0) + "/" + af.limit)} • Resume Exports: ${re.used || 0}/${re.limit ?? "∞"} • Cover Letters: ${ce.used || 0}/${ce.limit ?? "∞"}`;
    }
    updateQuotaBar('quota-autofills-val', 'quota-autofills-bar', af.unlimited === false ? af : { unlimited: true });
    updateQuotaBar('quota-resume-val', 'quota-resume-bar', re, 5);
    updateQuotaBar('quota-cl-val', 'quota-cl-bar', ce, 5);
    updateQuotaBar('quota-tracker-val', 'quota-tracker-bar', tr.unlimited === false ? tr : { unlimited: true });
  }
  const histEl = document.getElementById('sub-history-list');
  if (!histEl) return;
  const receipts = Array.isArray(data && data.receipts) ? data.receipts : [];
  const payments = Array.isArray(data && data.payments) ? data.payments : [];
  if (!payments.length) {
    histEl.textContent = 'No payments recorded on this account yet.';
    return;
  }
  const rcByPay = new Map(receipts.map(r => [r.razorpayPaymentId, r]));
  histEl.innerHTML = '';
  payments.forEach(p => {
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;justify-content:space-between;align-items:center;gap:10px;padding:10px 0;border-bottom:1px solid #E3E8EE;flex-wrap:wrap;';
    const dt = p.createdAt ? new Date(p.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
    const amt = `₹${(Number(p.amount || 0) / 100).toFixed(0)} ${p.currency || 'INR'}`;
    const envTag = p.environment === 'test' ? ' [TEST]' : '';
    const left = document.createElement('div');
    const titleDiv = document.createElement('div');
    titleDiv.style.cssText = 'color:#0A2540;font-weight:600;';
    titleDiv.textContent = `Pro 30-Day Pass • ${amt}${envTag}`;
    const metaDiv = document.createElement('div');
    metaDiv.style.cssText = 'font-family:var(--jxa-font-mono);font-size:11px;color:#5F7089;';
    metaDiv.textContent = `${dt} • ${p.paymentId} • ${p.entitlementStatus || p.status}`;
    left.append(titleDiv, metaDiv);
    row.appendChild(left);
    const rc = rcByPay.get(p.paymentId) || {
      receiptId: p.receiptId || ('RCPT-' + String(p.paymentId).slice(-6).toUpperCase()),
      userId: 'me',
      razorpayPaymentId: p.paymentId,
      razorpayOrderId: p.orderId,
      environment: p.environment || 'live',
      planName: 'JobXApply Pro (30-Day Prepaid Pass)',
      amount: p.amount,
      currency: p.currency || 'INR',
      createdAt: p.createdAt,
      validityEnd: p.createdAt ? p.createdAt + 30 * 86400000 : null
    };
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn-sm btn-sm-ghost';
    btn.textContent = 'View Receipt';
    btn.addEventListener('click', () => {
      const openRcpt = () => window.JobXApplyReceipt && window.JobXApplyReceipt.show(rc, { instant: true });
      if (window.JobXApplyReceipt) openRcpt();
      else {
        const s = document.createElement('script');
        s.src = 'payment-receipt.js';
        s.onload = openRcpt;
        document.head.appendChild(s);
      }
    });
    row.appendChild(btn);
    histEl.appendChild(row);
  });
}

async function savePasscode() {
  const p1 = document.getElementById('new-passcode').value;
  const p2 = document.getElementById('confirm-passcode').value;
  if(!p1) return showToast('Key cannot be empty', 'error');
  if(p1 !== p2) return showToast('Keys do not match', 'error');
  
  showToast('Updating Sync Key & re-encrypting data...');
  writePasscodeSession(p1);
  
  try {
    const state = await loadProfile();
    const activeProfile = state?.profile || {};
    const res = await saveProfile(activeProfile);
    if (res?.ok) {
      showToast('Sync Key updated successfully');
      window.dispatchEvent(new CustomEvent("jobxapply:authReady", {
        detail: { paired: true, email: localStorage.getItem('jxa_user_email') || "" }
      }));
    }
  } catch (err) {
    showToast('Key saved locally.', 'warn');
  }
  
  document.getElementById('passcode-form').style.display = 'none';
  document.getElementById('new-passcode').value = '';
  document.getElementById('confirm-passcode').value = '';
}

async function exportProfile() {
  showToast('Exporting data...');
  try {
    const token = localStorage.getItem('jxa_token') || '';
    const res = await fetch(`${SYNC_API}/profile/export`, { headers: { 'Authorization': 'Bearer ' + token } });
    if (!res.ok) throw new Error('Export fallback');
    const data = await res.blob();
    const url = URL.createObjectURL(data);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'jobxapply_backup.json';
    a.click();
    URL.revokeObjectURL(url);
    showToast('Backup saved successfully');
  } catch (err) {
    const local = localStorage.getItem('jxa_local_profile') || '{}';
    const blob = new Blob([local], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'jobxapply_profile_local.json';
    a.click();
    URL.revokeObjectURL(url);
    showToast('Local backup saved');
  }
}

function csvCell(val) {
  let s = String(val == null ? '' : val);
  if (/^(?:[=+\-@\t\r]| +[=+\-@])/.test(s)) {
    s = "'" + s;
  }
  return '"' + s.replace(/"/g, '""') + '"';
}

function exportApps() {
  const data = localStorage.getItem('jxa_applications') || '[]';
  let apps = [];
  try { apps = JSON.parse(data); } catch (_) { apps = []; }
  if(!Array.isArray(apps) || apps.length === 0) return showToast('No tracked applications to export', 'error');
  
  const headers = ['Company', 'Role', 'Status', 'Date Applied'];
  const rows = apps.map(a => [a?.company, a?.role, a?.status, a?.dateApplied].map(csvCell).join(','));
  const csv = [headers.join(','), ...rows].join('\n');
  
  const blob = new Blob([csv], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'jobxapply_tracker.csv';
  a.click();
  URL.revokeObjectURL(url);
  showToast('Jobs CSV saved');
}

function clearApps() {
  if(confirm('Clear all tracked applications? This cannot be undone.')) {
    localStorage.removeItem('jxa_applications');
    showToast('Job list cleared');
  }
}

function resetProfile() {
  if(confirm('Clear local profile cache? You will lose unsynced changes.')) {
    localStorage.removeItem('jxa_local_profile');
    showToast('Profile cache cleared');
  }
}

function factoryReset() {
  if(confirm('Sign out and erase all local data on this browser?')) {
    localStorage.clear();
    sessionStorage.clear();
    window.location.replace('index.html?logged_out=1');
  }
}

function togglePasscodeVisibility() {
  const el = document.getElementById('disp-passcode');
  const btn = document.getElementById('btn-toggle-key');
  const passcode = readPasscodeSession();
  if (el.textContent.includes('•')) {
    el.textContent = passcode || "(Not set)";
    btn.textContent = 'Hide';
  } else {
    el.textContent = '••••••••';
    btn.textContent = 'Show';
  }
}

function copyPasscodeToClipboard() {
  const passcode = readPasscodeSession();
  if (!passcode) return showToast("No Sync Key set yet.", "error");
  navigator.clipboard.writeText(passcode).then(() => {
    showToast("Sync Key copied!");
  });
}

async function loadPrivacyConsentState() {
  const summaryEl = document.getElementById('legal-acceptance-summary');
  const chkEl = document.getElementById('chk-settings-analytics');
  const lblEl = document.getElementById('lbl-settings-analytics');
  const localOptOut = localStorage.getItem('jxa_analytics_opt_out') === '1';
  if (chkEl) chkEl.checked = !localOptOut;
  if (lblEl) lblEl.textContent = localOptOut ? 'Opted Out' : 'Allowed';

  try {
    const apiBase = (typeof SYNC_API !== 'undefined') ? SYNC_API : '/api';
    const token = (typeof getAuthToken === 'function') ? getAuthToken() : (localStorage.getItem('jxa_token') || '');
    if (!token) { if (summaryEl) summaryEl.textContent = 'Sign in to view recorded policy acceptance.'; return; }
    const res = await fetch(`${apiBase}/legal/acceptance`, {
      headers: { 'Authorization': `Bearer ${token}` }
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.ok) {
      if (summaryEl) {
        if (data.accepted && data.acceptance) {
          summaryEl.textContent = `Accepted Terms ${data.acceptance.termsVersion} & Privacy ${data.acceptance.privacyVersion}`;
        } else {
          summaryEl.textContent = `Current versions: Terms ${data.requiredTermsVersion || 'latest'}, Privacy ${data.requiredPrivacyVersion || 'latest'} (review needed)`;
        }
      }
      if (data.acceptance && typeof data.acceptance.analyticsOptIn === 'boolean') {
        const optedIn = data.acceptance.analyticsOptIn;
        localStorage.setItem('jxa_analytics_opt_out', optedIn ? '0' : '1');
        if (chkEl) chkEl.checked = optedIn;
        if (lblEl) lblEl.textContent = optedIn ? 'Allowed' : 'Opted Out';
      }
    }
  } catch (_) { if (summaryEl) summaryEl.textContent = 'Terms of Service & Privacy Policy active (offline fallback).'; }
  if (summaryEl && summaryEl.textContent.includes('Checking recorded consent')) { summaryEl.textContent = 'Terms of Service & Privacy Policy active.'; }
}

async function toggleAnalyticsConsent(checkbox) {
  const optIn = !!(checkbox && checkbox.checked);
  const lblEl = document.getElementById('lbl-settings-analytics');
  localStorage.setItem('jxa_analytics_opt_out', optIn ? '0' : '1');
  if (lblEl) lblEl.textContent = optIn ? 'Allowed' : 'Opted Out';
  try {
    const apiBase = (typeof SYNC_API !== 'undefined') ? SYNC_API : '/api';
    const token = (typeof getAuthToken === 'function') ? getAuthToken() : (localStorage.getItem('jxa_token') || '');
    if (token) {
      await fetch(`${apiBase}/legal/consent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ analyticsOptIn: optIn })
      });
    }
    showToast(optIn ? 'Analytics consent enabled.' : 'Analytics consent withdrawn.');
  } catch (err) {
    showToast('Saved locally; server sync failed.', 'error');
  }
}

function disconnectExtensionSession() {
  removePasscodeSession();
  try { localStorage.removeItem('jxa_sync_passcode'); } catch (_) {}
  try { sessionStorage.removeItem('jxa_sync_passcode'); } catch (_) {}
  showToast('Local extension sync keys cleared from this browser.');
}

async function deleteAccountPermanently() {
  const confirmation = prompt('Type DELETE in all caps to permanently delete your JobXApply account and all personal data:');
  if (confirmation !== 'DELETE') {
    showToast('Account deletion cancelled.', 'error');
    return;
  }
  try {
    const apiBase = (typeof SYNC_API !== 'undefined') ? SYNC_API : '/api';
    const token = (typeof getAuthToken === 'function') ? getAuthToken() : (localStorage.getItem('jxa_token') || '');
    const res = await fetch(`${apiBase}/profile`, {
      method: 'DELETE',
      headers: {
        'Content-Type': 'application/json',
        'X-Confirm-Delete': 'DELETE',
        ...(token ? { 'Authorization': `Bearer ${token}` } : {})
      },
      body: JSON.stringify({ confirm: 'DELETE' })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      throw new Error(data.error || 'Account deletion failed.');
    }
    localStorage.clear();
    sessionStorage.clear();
    window.location.replace('index.html?deleted=1');
  } catch (err) {
    showToast(err.message || 'Could not delete account.', 'error');
  }
}

document.addEventListener('DOMContentLoaded', () => {
  loadSettings();
  loadPrivacyConsentState();
});


document.addEventListener("DOMContentLoaded", function () {
  var analyticsChk = document.getElementById("chk-settings-analytics");
  if (analyticsChk) analyticsChk.addEventListener("change", function () { toggleAnalyticsConsent(analyticsChk); });
  var actions = {
    togglePasscode: togglePasscodeVisibility,
    copyPasscode: copyPasscodeToClipboard,
    showPasscodeForm: function () { var f = document.getElementById("passcode-form"); if (f) f.style.display = "flex"; },
    savePasscode: savePasscode,
    hidePasscodeForm: function () { var f = document.getElementById("passcode-form"); if (f) f.style.display = "none"; },
    exportProfile: exportProfile,
    exportApps: exportApps,
    disconnectExt: disconnectExtensionSession,
    clearApps: clearApps,
    resetProfile: resetProfile,
    factoryReset: factoryReset,
    deleteAccount: deleteAccountPermanently
  };
  document.addEventListener("click", function (e) {
    var fc = e.target && e.target.closest && e.target.closest("[data-filter-cards]");
    if (fc) { filterSettingsCards(fc.dataset.filterCards, fc); return; }
    var act = e.target && e.target.closest && e.target.closest("[data-settings-act]");
    if (act && actions[act.dataset.settingsAct]) actions[act.dataset.settingsAct]();
  });
});
