/**
 * scripts/submit-indexnow.js
 * Submits public canonical URLs to the IndexNow protocol (Bing, Yandex, Seznam, Naver).
 *
 * Usage:
 *   node scripts/submit-indexnow.js --dry-run          # Validate URLs and payload without network call
 *   node scripts/submit-indexnow.js --live             # Submit all public URLs (run ONLY after deploy)
 *   node scripts/submit-indexnow.js --live --urls=/pricing.html,/about.html
 */

const fs = require('fs');
const https = require('https');
const path = require('path');

const HOST = 'jobxapply.netlify.app';
const KEY = process.env.INDEXNOW_KEY || 'fe9404f5dfb88d761a52cc46c2a68db5';
const KEY_LOCATION = `https://${HOST}/${KEY}.txt`;

const BLOCKED_PREFIXES = ['/admin', '/api', '/database'];
const PRIVATE_PAGES = new Set([
  '/dashboard.html', '/settings.html', '/profile-setup.html', '/auth.html',
  '/auth-callback.html', '/reset-password.html', '/apply-sandbox.html',
  '/autofill-lab.html', '/maintenance.html', '/onboarding.html', '/404.html'
]);

const DEFAULT_PUBLIC_URLS = [
  `https://${HOST}/`,
  `https://${HOST}/ats-checker.html`,
  `https://${HOST}/resume-builder.html`,
  `https://${HOST}/cover-letter.html`,
  `https://${HOST}/salary-calculator.html`,
  `https://${HOST}/jobs.html`,
  `https://${HOST}/extension-landing.html`,
  `https://${HOST}/extension-setup.html`,
  `https://${HOST}/tracker.html`,
  `https://${HOST}/tools.html`,
  `https://${HOST}/portals.html`,
  `https://${HOST}/gov-resizer.html`,
  `https://${HOST}/gov-ssc-cgl.html`,
  `https://${HOST}/gov-ibps-po.html`,
  `https://${HOST}/roadmap-software-engineer.html`,
  `https://${HOST}/roadmap-data-scientist.html`,
  `https://${HOST}/resume-importance.html`,
  `https://${HOST}/how-it-works.html`,
  `https://${HOST}/features.html`,
  `https://${HOST}/pricing.html`,
  `https://${HOST}/blog.html`,
  `https://${HOST}/blog-ats-friendly-resume.html`,
  `https://${HOST}/blog-reduce-repetitive-applications.html`,
  `https://${HOST}/blog-safe-autofill-review.html`,
  `https://${HOST}/about.html`,
  `https://${HOST}/contact.html`,
  `https://${HOST}/privacy-terms.html`
];

function filterPublicUrls(urls) {
  const seen = new Set();
  const clean = [];
  for (const raw of urls) {
    let u;
    try {
      u = new URL(raw);
    } catch (e) {
      continue;
    }
    if (u.protocol !== 'https:' || u.hostname !== HOST) continue;
    if (BLOCKED_PREFIXES.some(p => u.pathname.startsWith(p))) continue;
    if (PRIVATE_PAGES.has(u.pathname)) continue;
    const normalized = u.toString();
    if (!seen.has(normalized)) {
      seen.add(normalized);
      clean.push(normalized);
    }
  }
  return clean;
}

const args = process.argv.slice(2);
const isLive = args.includes('--live');
const isDryRun = args.includes('--dry-run') || !isLive;
const urlsArg = args.find(a => a.startsWith('--urls='));

let targetUrls = DEFAULT_PUBLIC_URLS;
if (urlsArg) {
  const paths = urlsArg.replace('--urls=', '').split(',').map(s => s.trim()).filter(Boolean);
  targetUrls = paths.map(p => (p.startsWith('http') ? p : `https://${HOST}${p.startsWith('/') ? p : '/' + p}`));
}

const validatedUrls = filterPublicUrls(targetUrls);
const keyFilePath = path.join(__dirname, '..', 'frontend', `${KEY}.txt`);
const keyFileExists = fs.existsSync(keyFilePath);

const payload = JSON.stringify({
  host: HOST,
  key: KEY,
  keyLocation: KEY_LOCATION,
  urlList: validatedUrls
});

if (isDryRun) {
  console.log('[DRY-RUN] IndexNow validation report:');
  console.log(`  Host: ${HOST}`);
  console.log(`  Key file present (${KEY}.txt): ${keyFileExists}`);
  console.log(`  Valid public URLs: ${validatedUrls.length}`);
  console.log('  Re-run with --live after production deploy to submit.');
  process.exit(keyFileExists && validatedUrls.length > 0 ? 0 : 1);
}

const options = {
  hostname: 'api.indexnow.org',
  port: 443,
  path: '/indexnow',
  method: 'POST',
  headers: {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload)
  }
};

console.log(`Submitting ${validatedUrls.length} public URLs to IndexNow (api.indexnow.org)...`);

const req = https.request(options, (res) => {
  console.log(`IndexNow Response Status: ${res.statusCode} ${res.statusMessage}`);
  let data = '';
  res.on('data', (chunk) => { data += chunk; });
  res.on('end', () => {
    if (res.statusCode === 200 || res.statusCode === 202) {
      console.log('Successfully submitted all URLs to IndexNow.');
    } else {
      console.log(`Response body: ${data || '(empty)'}`);
      process.exitCode = 1;
    }
  });
});

req.on('error', (e) => {
  console.error(`IndexNow submission error: ${e.message}`);
  process.exitCode = 1;
});

req.write(payload);
req.end();
