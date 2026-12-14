// 100% Free Public Access: Show Claude public header when logged out, workspace sidebar when signed in
(function initToolNav() {
  const navEl = document.getElementById('main-nav');
  const pubHd = document.getElementById('pub-hd');
  const pubFt = document.getElementById('pub-ft');
  if (localStorage.getItem('jxa_token')) {
    if (pubHd) pubHd.style.display = 'none';
    if (pubFt) pubFt.style.display = 'none';
    if (typeof renderNav === 'function') renderNav(navEl, 'salary-calculator.html');
  } else {
    document.body.classList.remove('jxa-workspace');
    if (navEl) navEl.style.display = 'none';
    if (pubHd) pubHd.style.display = 'block';
    if (pubFt) pubFt.style.display = 'block';
  }
})();

// Dynamic header badge & guest CTA check
(function() {
  const token = localStorage.getItem('jxa_token');
  const userEmail = localStorage.getItem('jxa_user_email');
  const badgeText = document.getElementById('signup-badge-text');
  const guestBanner = document.getElementById('guest-cta-banner');

  if ((token || userEmail) && badgeText) {
    badgeText.textContent = 'Cloud Synced \u2022 Verified Market Data';
  } else if (guestBanner) {
    guestBanner.style.display = 'flex';
  }
})();

// ── Verified Salary Benchmarks ───────────────────────────────────────────────
const SALARY_BENCHMARKS = {
  swe_junior: { baseUsd: [95000, 115000, 135000, 150000], baseInr: [7, 10, 14, 18] },
  swe_mid:    { baseUsd: [125000, 145000, 170000, 195000], baseInr: [14, 18, 26, 35] },
  swe_senior: { baseUsd: [165000, 190000, 225000, 260000], baseInr: [28, 38, 52, 70] },
  java:       { baseUsd: [125000, 145000, 170000, 195000], baseInr: [14, 18, 25, 34] },
  backend:    { baseUsd: [130000, 150000, 175000, 205000], baseInr: [15, 20, 28, 38] },
  frontend:   { baseUsd: [115000, 135000, 160000, 185000], baseInr: [12, 16, 24, 32] },
  fullstack:  { baseUsd: [120000, 140000, 165000, 190000], baseInr: [13, 17, 25, 34] },
  devops:     { baseUsd: [135000, 155000, 180000, 210000], baseInr: [16, 22, 30, 40] },
  data:       { baseUsd: [130000, 155000, 185000, 215000], baseInr: [15, 22, 32, 45] },
  qa:         { baseUsd: [90000, 110000, 130000, 150000],  baseInr: [6, 9, 13, 18] }
};

const LOCATION_MULTIPLIERS = {
  us_tier1: 1.15,
  us_tier2: 1.0,
  us_remote: 0.95,
  in_tier1: 1.1,
  in_tier2: 0.85,
  uk_eu: 0.85,
  global_remote: 0.90
};

let currentResult = null;
let currentTemplate = 'polite';

function runSalaryBenchmark() {
  const roleKey = document.getElementById('inp-role').value;
  const locKey = document.getElementById('inp-location').value;
  const offerRaw = parseFloat(document.getElementById('inp-offer').value) || 0;

  const isIndia = locKey.startsWith('in_');
  const roleData = SALARY_BENCHMARKS[roleKey] || SALARY_BENCHMARKS.swe_mid;
  const locMult = LOCATION_MULTIPLIERS[locKey] || 1.0;

  const baseArr = isIndia ? roleData.baseInr : roleData.baseUsd;
  const p25 = Math.round(baseArr[0] * locMult);
  const p50 = Math.round(baseArr[1] * locMult);
  const p75 = Math.round(baseArr[2] * locMult);
  const p90 = Math.round(baseArr[3] * locMult);

  const prefix = isIndia ? '₹' : '$';
  const suffix = isIndia ? ' LPA' : '';

  // Calculate Standing
  let standingClass = 'standing-median';
  let standingText = 'At Market Median';
  let pctNumber = 50;
  let advice = '';

  if (offerRaw < p25) {
    standingClass = 'standing-below';
    standingText = 'Below Market (High Leverage)';
    pctNumber = Math.max(12, Math.round((offerRaw / p25) * 25));
    const targetCounter = isIndia ? Math.round(p50 * 1.05) : Math.round(p50 * 1.05);
    advice = `Your offer of ${prefix}${offerRaw.toLocaleString()}${suffix} is below the 25th percentile market minimum (${prefix}${p25.toLocaleString()}${suffix}). We strongly recommend counter-offering with <strong>${prefix}${targetCounter.toLocaleString()}${suffix}</strong>.`;
  } else if (offerRaw < p50) {
    standingClass = 'standing-below';
    standingText = 'Moderate (Negotiable)';
    pctNumber = 25 + Math.round(((offerRaw - p25) / (p50 - p25)) * 25);
    const targetCounter = isIndia ? Math.round(offerRaw * 1.15) : Math.round(offerRaw * 1.12);
    advice = `Your offer of ${prefix}${offerRaw.toLocaleString()}${suffix} is near the market median (${prefix}${p50.toLocaleString()}${suffix}). Standard industry counter-offering targets <strong>${prefix}${targetCounter.toLocaleString()}${suffix}</strong> (+12-15%).`;
  } else if (offerRaw < p75) {
    standingClass = 'standing-median';
    standingText = 'Competitive Offer';
    pctNumber = 50 + Math.round(((offerRaw - p50) / (p75 - p50)) * 25);
    advice = `Your offer of ${prefix}${offerRaw.toLocaleString()}${suffix} is competitive (above median). You can ask for <strong>${prefix}${Math.round(offerRaw * 1.08).toLocaleString()}${suffix}</strong> or negotiate for extra signing bonus / remote flexibility.`;
  } else {
    standingClass = 'standing-top';
    standingText = 'Top Tier Offer';
    pctNumber = Math.min(95, 75 + Math.round(((offerRaw - p75) / (p90 - p75)) * 20));
    advice = `Your offer of ${prefix}${offerRaw.toLocaleString()}${suffix} is top tier (75th+ percentile). This is a strong offer. Consider asking for sign-on equity or a guaranteed performance review after 6 months.`;
  }

  // Update UI Elements
  const standingBadge = document.getElementById('benchmark-standing');
  if (standingBadge) {
    standingBadge.className = `standing-badge ${standingClass}`;
    standingBadge.textContent = standingText;
  }

  const pBar = document.getElementById('p-bar');
  if (pBar) pBar.style.width = pctNumber + '%';

  const sumEl = document.getElementById('position-summary');
  if (sumEl) sumEl.innerHTML = advice;

  document.getElementById('val-low').textContent = `${prefix}${p25.toLocaleString()}${suffix}`;
  document.getElementById('val-median').textContent = `${prefix}${p50.toLocaleString()}${suffix}`;
  document.getElementById('val-high').textContent = `${prefix}${p90.toLocaleString()}${suffix}`;

  renderPercentileSvg({ prefix, suffix, offerRaw, p25, p50, p75, p90, pctNumber });

  currentResult = {
    isIndia,
    prefix,
    suffix,
    offerRaw,
    p25,
    p50,
    p75,
    p90,
    targetCounter: isIndia ? Math.round(offerRaw * 1.15 || p50) : Math.round(offerRaw * 1.12 || p50)
  };

  updateEmailTemplate();
  updateTakeHomePay();
}

function setTemplate(tpl) {
  currentTemplate = tpl;
  document.querySelectorAll('.template-tab').forEach(b => b.classList.remove('active'));
  const activeBtn = document.getElementById('tab-' + tpl);
  if (activeBtn) activeBtn.classList.add('active');
  updateEmailTemplate();
}

function updateEmailTemplate() {
  if (!currentResult) return;
  const p = currentResult;
  const preview = document.getElementById('email-preview');
  if (!preview) return;

  const targetAmt = `${p.prefix}${p.targetCounter.toLocaleString()}${p.suffix}`;
  const currAmt = `${p.prefix}${p.offerRaw.toLocaleString()}${p.suffix}`;

  let body = '';

  if (currentTemplate === 'polite') {
    body = `Hi [Recruiter / Hiring Manager Name],

Thank you very much for extending the offer. I am genuinely excited about the role and the chance to contribute to the engineering team's milestones.

Based on recent market benchmarks for this position, along with the technical experience and immediate contributions I bring to the team, I was hoping we could meet at ${targetAmt}.

If we are able to align on this number, I would be thrilled to sign the offer immediately. Thank you for your flexibility and support throughout the process.

Best regards,
[Your Full Name]`;
  } else if (currentTemplate === 'competing') {
    body = `Hi [Recruiter / Hiring Manager Name],

Thank you again for the offer to join [Company Name]. I've really enjoyed our conversations and believe this team is the best fit for where I want to build my career.

I have received a competing offer of [enter the actual amount and currency]. However, [Company Name] remains my top choice because of the engineering culture and team roadmap.

If you are able to adjust the base salary to ${targetAmt}, I would decline the other opportunity and accept your offer today.

Thank you very much for your understanding and advocacy.

Warm regards,
[Your Full Name]`;
  } else if (currentTemplate === 'bonus') {
    body = `Hi [Recruiter / Hiring Manager Name],

Thank you for putting this offer package together. I am very enthusiastic about the work ahead and eager to hit the ground running.

I understand there may be internal salary bands for the base compensation of ${currAmt}. If base salary cannot be adjusted, would the team consider a one-time sign-on bonus of [e.g. $10,000 / ₹2,00,000] or an adjustment to the initial equity grant?

Bridging this gap would make my decision immediate and complete. I look forward to your thoughts.

Best regards,
[Your Full Name]`;
  } else if (currentTemplate === 'remote') {
    body = `Hi [Recruiter / Hiring Manager Name],

Thank you for extending the offer. I am thrilled by the prospect of joining the team and tackling these upcoming engineering initiatives.

While review of the overall compensation is very strong, work-life flexibility is a top priority for me. Would the team be open to formalizing a remote / hybrid schedule of [e.g. 2 days remote per week or flexible core hours]?

Confirming this arrangement would allow me to sign and finalize the offer with total confidence. Thank you for your consideration!

Best regards,
[Your Full Name]`;
  }

  preview.textContent = body;
}

function copyEmailTemplate() {
  const preview = document.getElementById('email-preview');
  if (!preview) return;
  navigator.clipboard.writeText(preview.textContent).then(() => {
    const status = document.getElementById('copy-status');
    if (status) {
      status.textContent = '✓ Copied to clipboard!';
      setTimeout(() => status.textContent = '', 2500);
    }
  });
}

function toggleTakeHome(btn) {
  const content = document.getElementById('takehome-content');
  if (!content) return;
  const isOpen = content.classList.toggle('open');
  const arrow = document.getElementById('takehome-arrow');
  if (arrow) arrow.innerHTML = isOpen ? '&#9652;' : '&#9662;';
}

function updateTakeHomePay() {
  if (!currentResult) return;
  const p = currentResult;
  let annual = p.offerRaw;
  if (p.isIndia) {
    annual = annual * 100000; // Convert LPA to INR
  }

  // Simplified approximate monthly in-hand
  // India: ~20% average effective deductions
  // US: ~25% average federal + state + FICA
  const taxRate = p.isIndia ? 0.20 : 0.26;
  const netAnnual = annual * (1 - taxRate);
  const netMonthly = Math.round(netAnnual / 12);

  const monthlyVal = document.getElementById('monthly-inhand-val');
  const rateVal = document.getElementById('monthly-tax-rate');

  if (monthlyVal) {
    monthlyVal.textContent = `${p.prefix}${netMonthly.toLocaleString()}/mo`;
  }
  if (rateVal) {
    rateVal.textContent = `~${Math.round(taxRate * 100)}%`;
  }
}

function renderPercentileSvg(d) {
  const svg = document.getElementById('percentile-svg');
  if (!svg) return;
  const xStart = 36, xEnd = 564, span = xEnd - xStart;
  const barY = 56, barH = 12;
  const pts = [
    { label: '25th', val: d.p25, x: xStart + span * 0.14, color: '#FF8A3D' },
    { label: '50th', val: d.p50, x: xStart + span * 0.42, color: '#635BFF' },
    { label: '75th', val: d.p75, x: xStart + span * 0.70, color: '#15BE53' },
    { label: '90th', val: d.p90, x: xStart + span * 0.94, color: '#0A2540' }
  ];
  const clampedPct = Math.max(4, Math.min(96, d.pctNumber || 50));
  const offerX = xStart + (span * clampedPct) / 100;
  const offerLabel = `Offer: ${d.prefix}${d.offerRaw.toLocaleString()}${d.suffix}`;
  const pillW = Math.max(96, offerLabel.length * 6.8 + 18);
  const pillX = Math.max(xStart, Math.min(xEnd - pillW, offerX - pillW / 2));
  const offerColor = d.offerRaw < d.p50 ? '#FF8A3D' : (d.offerRaw < d.p75 ? '#635BFF' : '#15BE53');

  svg.innerHTML = `
    <defs>
      <linearGradient id="jxaPctGrad" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stop-color="#FF8A3D"/>
        <stop offset="45%" stop-color="#635BFF"/>
        <stop offset="100%" stop-color="#15BE53"/>
      </linearGradient>
    </defs>
    <rect x="${xStart}" y="${barY}" width="${span}" height="${barH}" rx="6" fill="#EEF2F7"/>
    <rect x="${xStart}" y="${barY}" width="${Math.max(12, offerX - xStart)}" height="${barH}" rx="6" fill="url(#jxaPctGrad)" opacity="0.9"/>
    ${pts.map(p => `
      <line x1="${p.x}" y1="${barY - 5}" x2="${p.x}" y2="${barY + barH + 5}" stroke="#CBD5E1" stroke-width="1.5"/>
      <circle cx="${p.x}" cy="${barY + barH / 2}" r="4" fill="#FFFFFF" stroke="${p.color}" stroke-width="2"/>
      <text x="${p.x}" y="${barY + barH + 20}" text-anchor="middle" font-family="Geist, sans-serif" font-size="10.5" font-weight="600" fill="#5F7089">${p.label}</text>
      <text x="${p.x}" y="${barY + barH + 33}" text-anchor="middle" font-family="Geist Mono, monospace" font-size="10.5" font-weight="500" fill="#0A2540">${d.prefix}${p.val.toLocaleString()}${d.suffix}</text>
    `).join('')}
    <line x1="${offerX}" y1="26" x2="${offerX}" y2="${barY + barH + 2}" stroke="${offerColor}" stroke-width="2" stroke-dasharray="3,2"/>
    <rect x="${pillX}" y="4" width="${pillW}" height="22" rx="11" fill="${offerColor}"/>
    <text x="${pillX + pillW / 2}" y="18.5" text-anchor="middle" font-family="Geist, sans-serif" font-size="11" font-weight="600" fill="#FFFFFF">${offerLabel}</text>
    <circle cx="${offerX}" cy="${barY + barH / 2}" r="6" fill="${offerColor}" stroke="#FFFFFF" stroke-width="2"/>
  `;
}

// Initial calculation
runSalaryBenchmark();

document.addEventListener("DOMContentLoaded", function () {
  var role = document.getElementById("inp-role");
  var loc = document.getElementById("inp-location");
  var offer = document.getElementById("inp-offer");
  var btn = document.getElementById("btn-run-salary-benchmark");
  if (role) role.addEventListener("change", runSalaryBenchmark);
  if (loc) loc.addEventListener("change", runSalaryBenchmark);
  if (offer) offer.addEventListener("input", runSalaryBenchmark);
  if (btn) btn.addEventListener("click", runSalaryBenchmark);
  document.querySelectorAll("[data-sal-tpl]").forEach(function (t) {
    t.addEventListener("click", function () { setTemplate(t.dataset.salTpl); });
  });
  var cp = document.getElementById("btn-copy-sal-email");
  if (cp) cp.addEventListener("click", copyEmailTemplate);
  var th = document.getElementById("btn-toggle-take-home");
  if (th) th.addEventListener("click", function () { toggleTakeHome(th); });
});
